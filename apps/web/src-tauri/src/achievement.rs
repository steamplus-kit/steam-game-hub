/// 成就数据同步模块
///
/// 提供批量获取 Steam 游戏成就数据的能力。
/// 参考 SteamAchievementManager 的双 API 调用模式：
/// 1. ISteamUserStats/GetSchemaForGame — 获取成就定义（图标、描述、隐藏状态）
/// 2. ISteamUserStats/GetPlayerAchievements — 获取玩家解锁状态
/// 3. 合并两者数据为完整的成就记录
///
/// 通过 Tauri 事件向前端推送同步进度。

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::commands::SteamApiRequestParams;
use crate::steam_api;

// ═══ 类型定义 ═══

/// 单个成就条目（合并 Schema 和玩家状态后的完整数据）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AchievementEntry {
    /// 成就内部标识符
    pub apiname: String,
    /// 显示名称（已本地化）
    pub display_name: String,
    /// 描述文本（已本地化）
    pub description: String,
    /// 是否隐藏成就
    pub hidden: bool,
    /// 已解锁图标 URL
    pub icon: String,
    /// 未解锁图标 URL
    pub icongray: String,
    /// 当前是否已解锁
    pub achieved: bool,
    /// 解锁时间（Unix 时间戳，秒）
    pub unlocktime: u64,
    /// 全球完成百分比（可选）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub global_percent: Option<f64>,
}

/// 游戏成就记录（对应前端 AchievementRecord）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameAchievementRecord {
    pub app_id: u32,
    pub game_name: String,
    pub achievements: Vec<AchievementEntry>,
    pub total: u32,
    pub unlocked: u32,
    pub percentage: f64,
    pub language: String,
}

/// 单个游戏的同步结果
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSyncResult {
    pub app_id: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub record: Option<GameAchievementRecord>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// 批量同步请求参数
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncAchievementsParams {
    /// 要同步的游戏列表
    pub games: Vec<SyncGameItem>,
    /// Steam ID
    pub steam_id: String,
    /// API Key（可选，为空时从 Store 读取）
    #[serde(default)]
    pub api_key: String,
    /// 语言代码（默认 schinese）
    #[serde(default = "default_language")]
    pub language: String,
    /// 是否获取全球完成率
    #[serde(default)]
    pub include_global_percent: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncGameItem {
    pub app_id: u32,
    pub name: String,
}

fn default_language() -> String {
    "schinese".to_string()
}

/// 同步进度事件载荷
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AchievementSyncProgressPayload {
    pub app_id: u32,
    pub game_name: String,
    pub current: u32,
    pub total: u32,
    pub stage: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// 批量同步响应
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncAchievementsResponse {
    pub results: Vec<GameSyncResult>,
    pub total: u32,
    pub success_count: u32,
    pub error_count: u32,
}

// ═══ 辅助函数 ═══

/// 构建成就图标 URL
fn resolve_icon_url(icon: &str, app_id: u32) -> String {
    if icon.is_empty() {
        return String::new();
    }
    if icon.starts_with("http://") || icon.starts_with("https://") {
        return icon.to_string();
    }
    format!(
        "https://cdn.steamstatic.com/steamcommunity/public/images/apps/{}/{}",
        app_id, icon
    )
}

/// 构建通用 Steam API 请求参数
fn build_api_params(
    steam_id: &str,
    api_key: &str,
    interface: &str,
    method: &str,
    version: u32,
    extra_params: serde_json::Value,
) -> SteamApiRequestParams {
    let params = {
        let mut map = extra_params;
        if let Some(obj) = map.as_object_mut() {
            obj.insert(
                "steamid".to_string(),
                serde_json::Value::String(steam_id.to_string()),
            );
        }
        map
    };

    SteamApiRequestParams {
        interface: interface.to_string(),
        method: method.to_string(),
        version,
        params,
        api_key: api_key.to_string(),
    }
}

// ═══ 核心同步逻辑 ═══

/// 同步单个游戏的成就数据
async fn sync_single_game(
    app: &AppHandle,
    app_id: u32,
    game_name: &str,
    steam_id: &str,
    api_key: &str,
    language: &str,
    include_global_percent: bool,
) -> GameSyncResult {
    // 1. 获取玩家成就状态
    let player_params = serde_json::json!({
        "appid": app_id,
        "l": language
    });
    let player_req = build_api_params(
        steam_id,
        api_key,
        "ISteamUserStats",
        "GetPlayerAchievements",
        1,
        player_params,
    );

    let player_data = match steam_api::request(app, player_req).await {
        Ok(data) => data,
        Err(e) => {
            return GameSyncResult {
                app_id,
                record: None,
                error: Some(format!("获取玩家成就失败: {}", e)),
            };
        }
    };

    // 解析玩家成就数据
    let player_stats = match player_data.get("playerstats") {
        Some(stats) => stats,
        None => {
            return GameSyncResult {
                app_id,
                record: None,
                error: Some("响应中缺少 playerstats 字段".to_string()),
            };
        }
    };

    // 检查 success 字段
    let success = player_stats
        .get("success")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if !success {
        return GameSyncResult {
            app_id,
            record: None,
            error: Some("成就数据不可用（可能是私密游戏或无成就）".to_string()),
        };
    }

    let actual_game_name = player_stats
        .get("gameName")
        .and_then(|v| v.as_str())
        .unwrap_or(game_name)
        .to_string();

    let achievements_array = match player_stats.get("achievements").and_then(|v| v.as_array()) {
        Some(arr) => arr,
        None => {
            return GameSyncResult {
                app_id,
                record: None,
                error: Some("成就列表为空".to_string()),
            };
        }
    };

    if achievements_array.is_empty() {
        return GameSyncResult {
            app_id,
            record: None,
            error: Some("该游戏无成就".to_string()),
        };
    }

    // 2. 获取成就 Schema（图标、描述、隐藏状态）
    let schema_params = serde_json::json!({
        "appid": app_id,
        "l": language
    });
    let schema_req = build_api_params(
        steam_id,
        api_key,
        "ISteamUserStats",
        "GetSchemaForGame",
        2,
        schema_params,
    );

    let schema_map = match steam_api::request(app, schema_req).await {
        Ok(data) => {
            let mut map = std::collections::HashMap::new();
            if let Some(achievements) = data
                .get("game")
                .and_then(|g| g.get("availableGameStats"))
                .and_then(|s| s.get("achievements"))
                .and_then(|a| a.as_array())
            {
                for ach in achievements {
                    let name = ach
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let display_name = ach
                        .get("displayName")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&name)
                        .to_string();
                    let description = ach
                        .get("description")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let hidden = ach.get("hidden").and_then(|v| v.as_i64()).unwrap_or(0) == 1;
                    let icon = resolve_icon_url(
                        ach.get("icon").and_then(|v| v.as_str()).unwrap_or(""),
                        app_id,
                    );
                    let icongray = resolve_icon_url(
                        ach.get("icongray").and_then(|v| v.as_str()).unwrap_or(""),
                        app_id,
                    );

                    map.insert(
                        name,
                        (display_name, description, hidden, icon, icongray),
                    );
                }
            }
            map
        }
        Err(_) => std::collections::HashMap::new(),
    };

    // 3. 获取全球完成率（可选）
    let global_map = if include_global_percent {
        let global_params = serde_json::json!({
            "gameid": app_id
        });
        let global_req = build_api_params(
            steam_id,
            api_key,
            "ISteamUserStats",
            "GetGlobalAchievementPercentagesForApp",
            2,
            global_params,
        );

        match steam_api::request(app, global_req).await {
            Ok(data) => {
                let mut map = std::collections::HashMap::new();
                if let Some(achievements) = data
                    .get("achievementpercentages")
                    .and_then(|p| p.get("achievements"))
                    .and_then(|a| a.as_array())
                {
                    for ach in achievements {
                        let name = ach
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let percent = ach.get("percent").and_then(|v| v.as_f64()).unwrap_or(0.0);
                        map.insert(name, percent);
                    }
                }
                map
            }
            Err(_) => std::collections::HashMap::new(),
        }
    } else {
        std::collections::HashMap::new()
    };

    // 4. 合并数据
    let mut achievements: Vec<AchievementEntry> = Vec::new();
    for pa in achievements_array {
        let apiname = pa
            .get("apiname")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let achieved = pa.get("achieved").and_then(|v| v.as_i64()).unwrap_or(0) == 1;
        let unlocktime = pa.get("unlocktime").and_then(|v| v.as_u64()).unwrap_or(0);
        let name = pa
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&apiname)
            .to_string();
        let desc = pa
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let schema_info = schema_map.get(&apiname);
        let global_pct = global_map.get(&apiname).copied();

        achievements.push(AchievementEntry {
            apiname,
            display_name: schema_info
                .as_ref()
                .map(|s| s.0.clone())
                .unwrap_or_else(|| name.clone()),
            description: schema_info.as_ref().map(|s| s.1.clone()).unwrap_or(desc),
            hidden: schema_info.as_ref().map(|s| s.2).unwrap_or(false),
            icon: schema_info.as_ref().map(|s| s.3.clone()).unwrap_or_default(),
            icongray: schema_info.as_ref().map(|s| s.4.clone()).unwrap_or_default(),
            achieved,
            unlocktime,
            global_percent: global_pct,
        });
    }

    let total = achievements.len() as u32;
    let unlocked = achievements.iter().filter(|a| a.achieved).count() as u32;
    let percentage = if total > 0 {
        (unlocked as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    GameSyncResult {
        app_id,
        record: Some(GameAchievementRecord {
            app_id,
            game_name: actual_game_name,
            achievements,
            total,
            unlocked,
            percentage,
            language: language.to_string(),
        }),
        error: None,
    }
}

/// 批量同步成就数据
///
/// 按顺序逐个同步，每次 API 调用后等待 250ms 限流延迟。
/// 通过 Tauri 事件 `achievement:sync-progress` 向前端推送进度。
pub async fn batch_sync(
    app: &AppHandle,
    params: SyncAchievementsParams,
) -> Result<SyncAchievementsResponse, String> {
    let api_key = {
        let key = params.api_key.trim().to_string();
        if key.is_empty() {
            crate::steam_api::load_api_key(app)
        } else {
            key
        }
    };

    if api_key.is_empty() {
        return Err("API Key 缺失，请在设置中配置 Steam API Key".into());
    }

    let total = params.games.len() as u32;
    let mut results: Vec<GameSyncResult> = Vec::new();
    let mut success_count: u32 = 0;
    let mut error_count: u32 = 0;

    for (i, game) in params.games.iter().enumerate() {
        // 发送进度事件
        let _ = app.emit(
            "achievement:sync-progress",
            AchievementSyncProgressPayload {
                app_id: game.app_id,
                game_name: game.name.clone(),
                current: (i + 1) as u32,
                total,
                stage: "syncing".to_string(),
                error: None,
            },
        );

        let result = sync_single_game(
            app,
            game.app_id,
            &game.name,
            &params.steam_id,
            &api_key,
            &params.language,
            params.include_global_percent,
        )
        .await;

        if result.record.is_some() {
            success_count += 1;
        } else {
            error_count += 1;
        }

        // 发送完成进度事件
        let _ = app.emit(
            "achievement:sync-progress",
            AchievementSyncProgressPayload {
                app_id: game.app_id,
                game_name: game.name.clone(),
                current: (i + 1) as u32,
                total,
                stage: if result.error.is_some() {
                    "error".to_string()
                } else {
                    "done".to_string()
                },
                error: result.error.clone(),
            },
        );

        results.push(result);

        // 限流延迟（最后一个不需要等待）
        if i < params.games.len() - 1 {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    }

    Ok(SyncAchievementsResponse {
        results,
        total,
        success_count,
        error_count,
    })
}
