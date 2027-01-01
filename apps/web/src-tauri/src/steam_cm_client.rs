use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};

// ═══ 状态定义 ═══

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum SteamConnectionStatus {
    Disconnected,
    LoggingOn,
    LoggedOn,
    Disconnecting,
    Error { message: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamCMStatus {
    pub connection: SteamConnectionStatus,
    pub steam_id: Option<String>,
    pub account_name: Option<String>,
    pub active_app_ids: Vec<u32>,
    pub farm_state: Option<CardFarmState>,
}

impl Default for SteamCMStatus {
    fn default() -> Self {
        Self {
            connection: SteamConnectionStatus::Disconnected,
            steam_id: None,
            account_name: None,
            active_app_ids: Vec::new(),
            farm_state: None,
        }
    }
}

// ═══ 请求/响应类型（与 sidecar JSON-RPC 对齐） ═══

#[derive(Debug, Serialize)]
struct SidecarRequest {
    id: u64,
    method: String,
    params: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SidecarResponse {
    id: u64,
    result: Option<serde_json::Value>,
    error: Option<String>,
}

// ═══ 配置和业务类型 ═══

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamCredentials {
    pub account_name: String,
    pub password: String,
    pub refresh_token: Option<String>,
    pub steam_guard_code: Option<String>,
}

impl std::fmt::Debug for SteamCredentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SteamCredentials")
            .field("account_name", &self.account_name)
            .field("password", &"<redacted>")
            .field("refresh_token", &self.refresh_token.as_ref().map(|_| "<redacted>"))
            .field("steam_guard_code", &self.steam_guard_code.as_ref().map(|_| "<redacted>"))
            .finish()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamCMClientConfig {
    pub steam_api_key: Option<String>,
    pub steam_id: Option<String>,
    pub account_name: Option<String>,
    pub refresh_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FarmableGame {
    pub appid: u32,
    pub name: String,
    pub cards_remaining: u32,
    pub cards_total: u32,
    pub estimated_time_remaining: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardFarmConfig {
    pub max_concurrent: Option<u32>,
    pub max_time_per_game: Option<u32>,
    pub switch_interval: Option<u32>,
    pub auto_rotate: Option<bool>,
    pub check_interval: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardFarmState {
    pub is_running: bool,
    pub is_paused: bool,
    pub current_app_id: Option<u32>,
    pub queue_length: u32,
    pub total_completed: u32,
    pub total_dropped: u32,
    pub start_time: Option<f64>,
    pub last_check_time: Option<f64>,
}

// ═══ Sidecar 管理器 ═══

/// 可独立克隆的 sidecar 通信句柄。
///
/// 只持有 stdin / 请求计数 / 响应等待表，不持有 manager 的异步锁；
/// 调用方可以在发送请求（最长 30 秒）期间释放 manager 锁，避免阻塞其他命令。
#[derive(Clone)]
pub struct SidecarHandle {
    stdin: Arc<Mutex<ChildStdin>>,
    request_id: Arc<Mutex<u64>>,
    pending_responses: Arc<Mutex<HashMap<u64, tokio::sync::oneshot::Sender<SidecarResponse>>>>,
}

impl SidecarHandle {
    /// 向 sidecar 发送请求并等待响应
    pub async fn send_request(
        &self,
        method: &str,
        params: serde_json::Value,
    ) -> Result<serde_json::Value, String> {
        let id = {
            let mut counter = self.request_id.lock().unwrap_or_else(|p| p.into_inner());
            let id = *counter;
            *counter += 1;
            id
        };

        let (tx, rx) = tokio::sync::oneshot::channel();
        self.pending_responses
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .insert(id, tx);

        // 写入 stdin
        let request = SidecarRequest {
            id,
            method: method.to_string(),
            params,
        };
        let line = serde_json::to_string(&request).map_err(|e| e.to_string())?;

        let stdin = self.stdin.clone();
        std::thread::spawn(move || {
            let mut stdin = stdin.lock().unwrap_or_else(|p| p.into_inner());
            let _ = writeln!(stdin, "{}", line);
            let _ = stdin.flush();
        });

        // 等待响应（超时 30 秒）
        match tokio::time::timeout(std::time::Duration::from_secs(30), rx).await {
            Ok(Ok(response)) => {
                if let Some(error) = response.error {
                    Err(error)
                } else {
                    Ok(response.result.unwrap_or(serde_json::Value::Null))
                }
            }
            Ok(Err(_)) => Err("Response channel closed".to_string()),
            Err(_) => {
                self.pending_responses
                    .lock()
                    .unwrap_or_else(|p| p.into_inner())
                    .remove(&id);
                Err("Request timeout (30s)".to_string())
            }
        }
    }
}

pub struct SteamCMClientManager {
    status: Arc<Mutex<SteamCMStatus>>,
    child: Option<Child>,
    stdin: Option<Arc<Mutex<ChildStdin>>>,
    request_id: Arc<Mutex<u64>>,
    pending_responses: Arc<Mutex<HashMap<u64, tokio::sync::oneshot::Sender<SidecarResponse>>>>,
}

impl SteamCMClientManager {
    pub fn new() -> Self {
        Self {
            status: Arc::new(Mutex::new(SteamCMStatus::default())),
            child: None,
            stdin: None,
            request_id: Arc::new(Mutex::new(1)),
            pending_responses: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// 获取当前状态快照
    pub fn get_status_snapshot(&self) -> SteamCMStatus {
        self.status.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }

    /// 克隆出可独立使用的通信句柄（未启动 sidecar 时返回 None）
    pub fn sidecar_handle(&self) -> Option<SidecarHandle> {
        self.stdin.as_ref().map(|stdin| SidecarHandle {
            stdin: stdin.clone(),
            request_id: self.request_id.clone(),
            pending_responses: self.pending_responses.clone(),
        })
    }

    /// 启动 sidecar 子进程并开始读取 stdout
    fn start_sidecar(&mut self, app: &AppHandle) -> Result<(), String> {
        // 查找 sidecar 可执行文件
        // Tauri v2: sidecar 位于 src-tauri/binaries/ 目录，命名规则：
        //   {sidecar-name}-{target-triple}{ext}
        let sidecar_path = self.resolve_sidecar_path(app)?;

        let mut cmd = Command::new(&sidecar_path);
        cmd.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start sidecar: {}", e))?;

        let stdin = child.stdin.take().ok_or("Failed to open stdin")?;
        let stdout = child.stdout.take().ok_or("Failed to open stdout")?;

        self.stdin = Some(Arc::new(Mutex::new(stdin)));

        // 启动 stdout 读取线程
        let status = self.status.clone();
        let pending = self.pending_responses.clone();
        let app_handle = app.clone();

        std::thread::spawn(move || {
            Self::read_sidecar_output(stdout, status, pending, app_handle);
        });

        self.child = Some(child);
        Ok(())
    }

    /// 解析 sidecar 可执行文件路径
    fn resolve_sidecar_path(&self, app: &AppHandle) -> Result<std::path::PathBuf, String> {
        // Tauri v2: 使用 resource_dir 获取资源目录
        let resource_dir = app
            .path()
            .resource_dir()
            .map_err(|e| format!("Failed to get resource dir: {}", e))?;

        // 获取当前平台的 target triple
        let target_triple = if cfg!(target_os = "windows") {
            "x86_64-pc-windows-msvc"
        } else if cfg!(target_os = "macos") {
            if cfg!(target_arch = "aarch64") {
                "aarch64-apple-darwin"
            } else {
                "x86_64-apple-darwin"
            }
        } else if cfg!(target_os = "linux") {
            "x86_64-unknown-linux-gnu"
        } else {
            return Err(format!("Unsupported platform: {}", std::env::consts::OS));
        };

        let ext = if cfg!(target_os = "windows") { ".exe" } else { "" };
        let sidecar_name = format!("steam-client-sidecar-{}{}", target_triple, ext);

        // 尝试多个可能的路径
        let candidates = vec![
            resource_dir.join("binaries").join(&sidecar_name),
            resource_dir.join(&sidecar_name),
            resource_dir.join("../MacOS").join(&sidecar_name), // macOS .app bundle
        ];

        for candidate in &candidates {
            if candidate.exists() {
                return Ok(candidate.clone());
            }
        }

        Err(format!(
            "Sidecar not found. Tried: {}",
            candidates
                .iter()
                .map(|p| p.display().to_string())
                .collect::<Vec<_>>()
                .join(", ")
        ))
    }

    /// 从 sidecar stdout 读取 JSON 响应和事件通知
    fn read_sidecar_output(
        stdout: ChildStdout,
        status: Arc<Mutex<SteamCMStatus>>,
        pending: Arc<Mutex<HashMap<u64, tokio::sync::oneshot::Sender<SidecarResponse>>>>,
        app: AppHandle,
    ) {
        let reader = BufReader::new(stdout);
        for line in reader.lines() {
            let line = match line {
                Ok(l) => l,
                Err(e) => {
                    eprintln!("[Sidecar] stdout read error: {}", e);
                    break;
                }
            };

            let response: SidecarResponse = match serde_json::from_str(&line) {
                Ok(r) => r,
                Err(e) => {
                    eprintln!("[Sidecar] JSON parse error: {} | raw: {}", e, line);
                    continue;
                }
            };

            // id=0 表示事件通知
            if response.id == 0 {
                Self::handle_sidecar_event(&status, &response, &app);
                continue;
            }

            // id>0 表示请求响应，分发给等待的 oneshot
            let sender = pending.lock().unwrap_or_else(|p| p.into_inner()).remove(&response.id);
            if let Some(tx) = sender {
                let _ = tx.send(response);
            }
        }

        eprintln!("[Sidecar] stdout stream ended");
    }

    /// 处理 sidecar 推送的事件通知
    fn handle_sidecar_event(
        status: &Arc<Mutex<SteamCMStatus>>,
        response: &SidecarResponse,
        app: &AppHandle,
    ) {
        let Some(result) = &response.result else { return };
        let Some(event_name) = result.get("event").and_then(|v| v.as_str()) else {
            return;
        };

        match event_name {
            "statusChanged" => {
                let new_status = result
                    .get("status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("disconnected");
                let error_msg = result.get("error").and_then(|v| v.as_str());

                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                s.connection = match new_status {
                    "loggedOn" => SteamConnectionStatus::LoggedOn,
                    "loggingOn" => SteamConnectionStatus::LoggingOn,
                    "disconnecting" => SteamConnectionStatus::Disconnecting,
                    "error" => SteamConnectionStatus::Error {
                        message: error_msg.unwrap_or("Unknown error").to_string(),
                    },
                    _ => SteamConnectionStatus::Disconnected,
                };

                if new_status == "loggedOn" {
                    // 登录成功后从 result 获取 steamId/accountName
                    // (这些会在 get_status 响应中更新)
                }

                let _ = app.emit("steam-cm-status-changed", &*s);
            }
            "gameStarted" => {
                let appid = result.get("appid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                if !s.active_app_ids.contains(&appid) {
                    s.active_app_ids.push(appid);
                }
                let _ = app.emit("steam-cm-game-started", appid);
            }
            "gameStopped" => {
                let appid = result.get("appid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                s.active_app_ids.retain(|&id| id != appid);
                let _ = app.emit("steam-cm-game-stopped", appid);
            }
            "farmStateChanged" => {
                let farm_state: Option<CardFarmState> =
                    serde_json::from_value(result.clone()).ok();
                let mut s = status.lock().unwrap_or_else(|p| p.into_inner());
                s.farm_state = farm_state;
                let _ = app.emit("steam-cm-farm-changed", &s.farm_state);
            }
            "cardDropped" => {
                let _ = app.emit("steam-cm-card-dropped", result.clone());
            }
            "steamGuardRequired" => {
                let domain = result.get("domain").and_then(|v| v.as_str());
                let last_wrong = result
                    .get("lastCodeWrong")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let _ = app.emit(
                    "steam-cm-steam-guard-required",
                    serde_json::json!({
                        "domain": domain,
                        "lastCodeWrong": last_wrong,
                    }),
                );
            }
            _ => {
                eprintln!("[Sidecar] Unknown event: {}", event_name);
            }
        }
    }

    /// 停止 sidecar 子进程
    fn stop_sidecar(&mut self) {
        self.stdin = None; // 关闭 stdin，sidecar 会优雅退出
        if let Some(mut child) = self.child.take() {
            // 给 sidecar 2 秒优雅退出
            let _ = child.kill();
        }
    }
}

// ═══ Tauri 命令 ═══

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_login(
    app: AppHandle,
    credentials: SteamCredentials,
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    // 验证 credentials
    if credentials.account_name.is_empty() {
        let mgr = manager.lock().await;
        let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());
        status.connection = SteamConnectionStatus::Error {
            message: "Steam account name is required".to_string(),
        };
        return Err("Steam account name is required".to_string());
    }

    // 设置 LoggingOn 状态
    {
        let mgr = manager.lock().await;
        let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());
        status.connection = SteamConnectionStatus::LoggingOn;
    }

    // 启动 sidecar（如果未启动）
    {
        let mut mgr = manager.lock().await;
        if mgr.child.is_none() {
            mgr.start_sidecar(&app)?;
        }
    }

    // 通过 sidecar 执行登录（先取出句柄，避免 30 秒等待期间持有 manager 锁）
    let params = serde_json::json!({
        "credentials": {
            "accountName": credentials.account_name,
            "password": credentials.password,
            "refreshToken": credentials.refresh_token,
            "steamGuardCode": credentials.steam_guard_code,
        },
        "options": {}
    });

    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    let result = handle.send_request("login", params).await;

    match result {
        Ok(login_result) => {
            // 登录成功，更新本地状态缓存
            let mgr = manager.lock().await;
            let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());
            status.connection = SteamConnectionStatus::LoggedOn;
            status.steam_id = login_result
                .get("steamId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            status.account_name = login_result
                .get("accountName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let _ = app.emit("steam-cm-status-changed", &*status);
            Ok(status.clone())
        }
        Err(e) => {
            let mgr = manager.lock().await;
            let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());
            status.connection = SteamConnectionStatus::Error {
                message: e.clone(),
            };
            let _ = app.emit("steam-cm-status-changed", &*status);
            Err(e)
        }
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_logout(
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle()
    };
    let _result = match handle {
        Some(h) => h.send_request("logout", serde_json::json!({})).await,
        None => Err("Sidecar not started".to_string()),
    };

    {
        let mut mgr = manager.lock().await;
        mgr.stop_sidecar();
        let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());
        status.connection = SteamConnectionStatus::Disconnected;
        status.steam_id = None;
        status.account_name = None;
        status.active_app_ids.clear();
        status.farm_state = None;
        Ok(status.clone())
    }
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_simulate_games(
    app_ids: Vec<u32>,
    names: Option<HashMap<u32, String>>,
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let mut params = serde_json::json!({ "appids": app_ids });
    if let Some(n) = names {
        params["names"] = serde_json::to_value(n).unwrap_or_default();
    }

    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("simulate_games", params).await?;

    // 状态更新会通过 sidecar 事件自动推送
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_stop_games(
    app_ids: Option<Vec<u32>>,
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let params = serde_json::json!({
        "appids": app_ids,
    });

    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("stop_games", params).await?;
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_start_farming(
    queue: Vec<FarmableGame>,
    config: Option<CardFarmConfig>,
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let params = serde_json::json!({
        "queue": queue,
        "config": config,
    });

    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("start_farming", params).await?;
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_stop_farming(
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("stop_farming", serde_json::json!({})).await?;
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_pause_farming(
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("pause_farming", serde_json::json!({})).await?;
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_resume_farming(
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle.send_request("resume_farming", serde_json::json!({})).await?;
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_get_status(
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<SteamCMStatus, String> {
    // 如果 sidecar 正在运行，先从 sidecar 获取最新状态
    let handle = {
        let mgr = manager.lock().await;
        if mgr.child.is_some() {
            mgr.sidecar_handle()
        } else {
            None
        }
    };
    let sidecar_status = match handle {
        Some(h) => h.send_request("get_status", serde_json::json!({})).await.ok(),
        None => None,
    };

    // 如果 sidecar 返回了状态，用它更新本地缓存
    if let Some(result) = sidecar_status {
        let mgr = manager.lock().await;
        let mut status = mgr.status.lock().unwrap_or_else(|p| p.into_inner());

        if let Some(s) = result.get("status").and_then(|v| v.as_str()) {
            status.connection = match s {
                "loggedOn" => SteamConnectionStatus::LoggedOn,
                "loggingOn" => SteamConnectionStatus::LoggingOn,
                "disconnecting" => SteamConnectionStatus::Disconnecting,
                _ => SteamConnectionStatus::Disconnected,
            };
        }
        status.steam_id = result
            .get("steamId")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        status.account_name = result
            .get("accountName")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        status.active_app_ids = result
            .get("activeAppIds")
            .and_then(|v| serde_json::from_value(v.clone()).ok())
            .unwrap_or_default();

        return Ok(status.clone());
    }

    // sidecar 未运行，返回本地缓存
    let mgr = manager.lock().await;
    Ok(mgr.get_status_snapshot())
}

#[tauri::command(rename_all = "camelCase")]
pub async fn steam_cm_get_product_info(
    app_ids: Vec<u32>,
    manager: tauri::State<'_, Arc<tokio::sync::Mutex<SteamCMClientManager>>>,
) -> Result<serde_json::Value, String> {
    if app_ids.is_empty() {
        return Err("app_ids is required".to_string());
    }
    let handle = {
        let mgr = manager.lock().await;
        mgr.sidecar_handle().ok_or("Sidecar not started")?
    };
    handle
        .send_request("get_product_info", serde_json::json!({ "appids": app_ids }))
        .await
}
