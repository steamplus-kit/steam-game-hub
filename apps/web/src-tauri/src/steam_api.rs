use std::time::Duration;

use serde_json::Value;
use tauri_plugin_store::StoreExt;

use crate::commands::SteamApiRequestParams;

/// Steam Web API 基础地址。
const STEAM_API_BASE: &str = "https://api.steampowered.com";

/// 全局复用的 reqwest HTTP 客户端，避免每次请求创建新实例。
fn http_client() -> &'static reqwest::Client {
    static CLIENT: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .expect("构建 HTTP 客户端失败")
    })
}

/// 将 Steam API 请求参数中的 JSON 对象转换为查询字符串键值对。
fn append_json_params(query: &mut Vec<(String, String)>, params: &Value) {
    let Some(map) = params.as_object() else {
        return;
    };

    for (key, value) in map {
        if key == "key" || key == "format" {
            continue;
        }

        match value {
            Value::String(s) => query.push((key.clone(), s.clone())),
            Value::Number(n) => query.push((key.clone(), n.to_string())),
            Value::Bool(b) => query.push((key.clone(), if *b { "1".into() } else { "0".into() })),
            Value::Array(arr) => {
                let parts: Vec<String> = arr
                    .iter()
                    .filter_map(|item| match item {
                        Value::String(s) => Some(s.clone()),
                        Value::Number(n) => Some(n.to_string()),
                        _ => None,
                    })
                    .collect();
                if !parts.is_empty() {
                    query.push((key.clone(), parts.join(",")));
                }
            }
            _ => {}
        }
    }
}

/// 从 Tauri Store 读取已保存的 Steam API Key
pub fn load_api_key(app: &tauri::AppHandle) -> String {
    match app.store("settings.json") {
        Ok(store) => store
            .get("app-settings")
            .and_then(|v| {
                v.get("steamApiKey")
                    .and_then(|k| k.as_str().map(|s| s.to_string()))
            })
            .unwrap_or_default(),
        Err(_) => String::new(),
    }
}

/// 代理 Steam Web API 请求。
///
/// API Key 优先级：
/// 1. 前端通过 `steam_api_request` 命令显式传入
/// 2. 从 Tauri Store 读取已保存的配置（自动注入）
pub async fn request(
    app: &tauri::AppHandle,
    params: SteamApiRequestParams,
) -> Result<Value, String> {
    // API Key：优先使用前端传入，否则从 Store 读取
    let api_key = {
        let key = params.api_key.trim().to_string();
        if key.is_empty() {
            load_api_key(app)
        } else {
            key
        }
    };

    #[cfg(debug_assertions)]
    eprintln!(
        "[steam_api] interface={} method={} v{} api_key_len={}",
        params.interface,
        params.method,
        params.version,
        api_key.len(),
    );

    if api_key.is_empty() {
        return Err("API Key 缺失，请在设置中配置 Steam API Key".into());
    }
    if params.interface.is_empty() || params.method.is_empty() {
        return Err("接口名称或方法名称不能为空".into());
    }

    // interface / method 只允许字母、数字和下划线，避免路径穿越与 URL 混淆
    let is_identifier = |s: &str| {
        !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    };
    if !is_identifier(&params.interface) {
        return Err(format!("非法的接口名称: {}", params.interface));
    }
    if !is_identifier(&params.method) {
        return Err(format!("非法的方法名称: {}", params.method));
    }
    if params.version == 0 || params.version > 100 {
        return Err(format!("非法的接口版本: {}", params.version));
    }

    let version = format!("v{:04}", params.version);
    let url = format!(
        "{}/{}/{}/{}/",
        STEAM_API_BASE, params.interface, params.method, version
    );

    let mut query: Vec<(String, String)> = Vec::new();
    append_json_params(&mut query, &params.params);
    query.push(("key".into(), api_key));
    query.push(("format".into(), "json".into()));

    #[cfg(debug_assertions)]
    eprintln!(
        "[steam_api] GET {}?{}",
        url,
        query
            .iter()
            .map(|(k, v)| format!("{}={}", k, v))
            .collect::<Vec<_>>()
            .join("&")
    );

    let response = http_client()
        .get(&url)
        .header(
            "User-Agent",
            "SteamGameHub/1.0 (+https://github.com/steamplus-kit/steam-game-hub)",
        )
        .header("Accept", "application/json")
        .query(&query)
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {}", e))?;

    let status = response.status();
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        return Err("Steam API 请求过于频繁，请稍后再试".into());
    }

    // 对于非 2xx 响应，先读取响应体：
    // - 如果能解析为 JSON，照常返回（Steam 部分 API 如 GetPlayerAchievements 对无成就游戏返回 400 + 有效 JSON）
    // - 如果不是 JSON，才报错
    if !status.is_success() {
        let text = response
            .text()
            .await
            .unwrap_or_default();
        // 尝试解析为 JSON
        if let Ok(data) = serde_json::from_str::<serde_json::Value>(&text) {
            return Ok(data);
        }
        // 非 JSON 响应，返回错误
        let truncated: String = text.chars().take(200).collect();
        return Err(format!("Steam API 错误 (HTTP {}): {}", status, truncated));
    }

    let data = response
        .json()
        .await
        .map_err(|e| format!("解析响应失败: {}", e))?;
    Ok(data)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::append_json_params;

    #[test]
    fn append_json_params_ignores_key_and_format() {
        let mut query = Vec::new();
        append_json_params(
            &mut query,
            &json!({"key": "secret", "format": "xml", "steamid": "123"}),
        );
        assert_eq!(query, vec![("steamid".into(), "123".into())]);
    }

    #[test]
    fn append_json_params_serializes_common_types() {
        let mut query = Vec::new();
        append_json_params(
            &mut query,
            &json!({
                "steamid": "76561198000000000",
                "include_appinfo": 1,
                "include_played_free_games": true,
                "ignored": null,
                "steamids": ["1", "2"]
            }),
        );
        assert!(query.contains(&("steamid".into(), "76561198000000000".into())));
        assert!(query.contains(&("include_appinfo".into(), "1".into())));
        assert!(query.contains(&("include_played_free_games".into(), "1".into())));
        assert!(query.contains(&("steamids".into(), "1,2".into())));
    }
}
