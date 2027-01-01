use serde::{Deserialize, Serialize};
use tauri::State;

use crate::scheduler::{IdleScheduler, IdleStatus};
use crate::achievement::{SyncAchievementsParams, SyncAchievementsResponse};
use crate::steam_status::{LocalAppsSummary, SteamStatus, LocalGame};
use crate::db::{ReportStatsCacheRecord, save_report_stats_cache, update_report_stats_cache, get_report_stats_cache};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IdleResponse {
    pub success: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchIdleResponse {
    pub queue: Vec<u32>,
    pub started: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SteamApiRequestParams {
    pub interface: String,
    pub method: String,
    pub version: u32,
    pub params: serde_json::Value,
    #[serde(rename = "apiKey")]
    pub api_key: String,
}

#[tauri::command]
pub async fn start_idle(appid: u32) -> Result<IdleResponse, String> {
    if appid == 0 {
        return Err("Invalid AppID.".into());
    }

    crate::idle_control::start_game(appid).await?;

    Ok(IdleResponse {
        success: true,
        message: format!("Started game {} for card farming.", appid),
    })
}

#[tauri::command]
pub async fn stop_idle(appid: u32) -> Result<IdleResponse, String> {
    if appid == 0 {
        return Err("Invalid AppID.".into());
    }

    crate::idle_control::stop_game(appid).await?;

    Ok(IdleResponse {
        success: true,
        message: format!("Stopped game {} card farming.", appid),
    })
}

#[tauri::command(rename_all = "camelCase")]
pub async fn start_batch_idle(
    state: State<'_, IdleScheduler>,
    appids: Vec<u32>,
    steam_id: Option<String>,
    api_key: Option<String>,
) -> Result<BatchIdleResponse, String> {
    if appids.is_empty() {
        return Err("Card farming queue is empty. Select at least one game.".into());
    }

    let queue = appids.clone();
    state.start_batch(appids, steam_id, api_key).await?;

    Ok(BatchIdleResponse {
        queue,
        started: true,
    })
}

#[tauri::command]
pub async fn stop_all_idle(state: State<'_, IdleScheduler>) -> Result<IdleResponse, String> {
    state.cancel().await?;

    Ok(IdleResponse {
        success: true,
        message: "Stopped all card farming tasks.".into(),
    })
}

#[tauri::command]
pub async fn pause_batch_idle(state: State<'_, IdleScheduler>) -> Result<IdleResponse, String> {
    state.pause().await?;

    Ok(IdleResponse {
        success: true,
        message: "Batch card farming paused.".into(),
    })
}

#[tauri::command]
pub async fn resume_batch_idle(state: State<'_, IdleScheduler>) -> Result<IdleResponse, String> {
    state.resume().await?;

    Ok(IdleResponse {
        success: true,
        message: "Batch card farming resumed.".into(),
    })
}

#[tauri::command]
pub async fn cancel_batch_idle(state: State<'_, IdleScheduler>) -> Result<IdleResponse, String> {
    state.cancel().await?;

    Ok(IdleResponse {
        success: true,
        message: "Batch card farming cancelled.".into(),
    })
}

#[tauri::command]
pub async fn get_idle_status(state: State<'_, IdleScheduler>) -> Result<IdleStatus, String> {
    Ok(state.status().await)
}

#[tauri::command]
pub async fn steam_api_request(app: tauri::AppHandle, params: SteamApiRequestParams) -> Result<serde_json::Value, String> {
    crate::steam_api::request(&app, params).await
}

/// 获取 Steam 客户端运行状态（轻量级，不扫描本地应用）
#[tauri::command]
pub fn get_steam_status() -> SteamStatus {
    crate::steam_process::get_steam_status()
}

/// 获取 Steam 客户端运行状态汇总（包含本地应用统计）
///
/// 此命令会扫描所有 Steam 库文件夹，获取已安装应用数量和总大小。
/// 由于涉及文件系统扫描，调用开销较大，建议在需要完整统计时使用。
#[tauri::command]
pub fn get_steam_status_with_summary() -> SteamStatus {
    crate::steam_process::get_steam_status_with_summary()
}

/// 扫描本地 Steam 库文件夹，返回已安装游戏列表
#[tauri::command]
pub fn scan_local_games() -> Result<Vec<LocalGame>, String> {
    let status = crate::steam_process::get_steam_status();
    let steam_path = status.steam_path.as_deref().ok_or("Steam 安装路径未找到")?;
    crate::steam_local::scan_all_libraries(steam_path)
}

/// 扫描本地 Steam 应用并返回汇总信息（包含总数、已安装数、总大小）
#[tauri::command]
pub fn scan_local_apps_with_summary() -> Result<LocalAppsSummary, String> {
    let status = crate::steam_process::get_steam_status();
    let steam_path = status.steam_path.as_deref().ok_or("Steam 安装路径未找到")?;
    crate::steam_local::scan_all_libraries_with_summary(steam_path)
}

/// 批量同步游戏成就数据
///
/// 接收游戏列表，逐个调用 GetSchemaForGame + GetPlayerAchievements，
/// 合并为完整的成就记录返回。通过 Tauri 事件 `achievement:sync-progress` 推送进度。
#[tauri::command]
pub async fn sync_achievements(
    app: tauri::AppHandle,
    params: SyncAchievementsParams,
) -> Result<SyncAchievementsResponse, String> {
    crate::achievement::batch_sync(&app, params).await
}

// ═══ 报表统计缓存命令 ═══

#[tauri::command]
pub fn save_report_cache(records: Vec<ReportStatsCacheRecord>) -> Result<(), String> {
    save_report_stats_cache(records).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_report_cache(records: Vec<ReportStatsCacheRecord>) -> Result<(), String> {
    update_report_stats_cache(records).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_report_cache() -> Result<Vec<ReportStatsCacheRecord>, String> {
    get_report_stats_cache().map_err(|e| e.to_string())
}

// ═══ 用户 Steam 地区检测 ═══

/// 语言 → 默认货币/地区映射
fn language_to_region(lang: &str) -> (&str, &str) {
    match lang.to_lowercase().as_str() {
        "schinese" | "tchinese" => ("CN", "CNY"),
        "japanese" => ("JP", "JPY"),
        "koreana" => ("KR", "KRW"),
        "thai" => ("TH", "THB"),
        "brazilian" => ("BR", "BRL"),
        "russian" => ("RU", "RUB"),
        "turkish" => ("TR", "TRY"),
        "spanish" | "latam" => ("ES", "EUR"),
        "german" => ("DE", "EUR"),
        "french" => ("FR", "EUR"),
        "italian" => ("IT", "EUR"),
        "portuguese" => ("PT", "EUR"),
        "polish" => ("PL", "PLN"),
        "dutch" => ("NL", "EUR"),
        "czech" => ("CZ", "CZK"),
        "hungarian" => ("HU", "HUF"),
        "romanian" => ("RO", "RON"),
        "swedish" => ("SE", "SEK"),
        "norwegian" => ("NO", "NOK"),
        "danish" => ("DK", "DKK"),
        "finnish" => ("FI", "EUR"),
        "greek" => ("GR", "EUR"),
        "ukrainian" => ("UA", "UAH"),
        "vietnamese" => ("VN", "VND"),
        "indonesian" => ("ID", "IDR"),
        "bulgarian" => ("BG", "BGN"),
        _ => ("US", "USD"),
    }
}

/// 从 Steam config.vdf 中提取 Language 字段
fn read_steam_language(steam_path: &str) -> Option<String> {
    let config_path = std::path::Path::new(steam_path).join("config").join("config.vdf");
    let content = std::fs::read_to_string(config_path).ok()?;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("\"Language\"") {
            // 格式: "Language"		"schinese"
            if let Some(val) = trimmed.split_whitespace().nth(1) {
                return Some(val.trim_matches('"').to_string());
            }
        }
    }
    None
}

/// 获取当前 Steam 用户的地区和货币信息
///
/// 检测策略：
/// 1. 读取 Steam config.vdf 中的 Language 设置，映射到默认地区/货币
/// 2. 返回地区代码和货币代码供前端辅助判断
#[tauri::command]
pub fn get_steam_user_region() -> Result<serde_json::Value, String> {
    let status = crate::steam_process::get_steam_status();
    let steam_path = status.steam_path.as_deref().unwrap_or("");

    if steam_path.is_empty() {
        return Ok(serde_json::json!({
            "region": "US",
            "currency": "USD",
            "language": "english",
            "source": "default"
        }));
    }

    let language = read_steam_language(steam_path).unwrap_or_else(|| "english".to_string());
    let (region, currency) = language_to_region(&language);

    Ok(serde_json::json!({
        "region": region,
        "currency": currency,
        "language": language,
        "source": "config_vdf"
    }))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::SteamApiRequestParams;

    #[test]
    fn steam_api_request_params_serializes_from_frontend_json() {
        let params: SteamApiRequestParams = serde_json::from_str(
            r#"{
                "interface": "IPlayerService",
                "method": "GetOwnedGames",
                "version": 1,
                "params": { "steamid": "76561198000000000", "include_appinfo": 1 },
                "apiKey": "test-key"
            }"#,
        )
        .expect("should parse frontend JSON");

        assert_eq!(params.interface, "IPlayerService");
        assert_eq!(params.method, "GetOwnedGames");
        assert_eq!(params.version, 1);
        assert_eq!(params.api_key, "test-key");
        assert_eq!(
            params.params,
            json!({ "steamid": "76561198000000000", "include_appinfo": 1 })
        );
    }
}
