use std::{
    collections::HashSet,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;
use tokio::time::interval;

use crate::steam_process::get_running_apps_from_registry;
use crate::steam_status::RunningApp;

const POLL_INTERVAL: Duration = Duration::from_secs(5);
const EVENT_NAME: &str = "app-status:running-apps";

/// 运行应用轮询事件负载
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppsPayload {
    /// 当前运行中的应用列表
    pub apps: Vec<RunningApp>,
    /// 事件时间戳（Unix 毫秒）
    pub timestamp: u64,
}

/// 本地 Steam 应用状态轮询器
///
/// 以固定间隔读取 Windows 注册表中 Steam 运行应用列表，并通过 Tauri 事件推送到前端。
/// 前端负责维护会话开始/结束时间，并将完成的游玩会话写入 IndexedDB。
#[derive(Clone)]
pub struct AppStatusPoller {
    app_handle: AppHandle,
    last_app_ids: Arc<Mutex<HashSet<u32>>>,
}

impl AppStatusPoller {
    pub fn new(app_handle: AppHandle) -> Self {
        Self {
            app_handle,
            last_app_ids: Arc::new(Mutex::new(HashSet::new())),
        }
    }

    /// 启动后台轮询任务
    pub fn start(&self) {
        let app_handle = self.app_handle.clone();
        let last_app_ids = self.last_app_ids.clone();

        tauri::async_runtime::spawn(async move {
            let mut ticker = interval(POLL_INTERVAL);
            // 首次立即执行一次
            ticker.tick().await;

            loop {
                ticker.tick().await;

                let apps = get_running_apps_from_registry();
                let current_ids: HashSet<u32> = apps.iter().map(|a| a.app_id).collect();

                let should_emit = {
                    let mut last = last_app_ids.lock().await;
                    let changed = *last != current_ids;
                    if changed {
                        *last = current_ids;
                    }
                    changed
                };

                if should_emit {
                    let payload = RunningAppsPayload {
                        apps,
                        timestamp: timestamp_millis(),
                    };
                    let _ = app_handle.emit(EVENT_NAME, payload);
                }
            }
        });
    }

    /// 立即手动触发一次事件（供前端初始化或刷新时调用）
    pub async fn emit_now(&self) -> Result<(), String> {
        let apps = get_running_apps_from_registry();
        let current_ids: HashSet<u32> = apps.iter().map(|a| a.app_id).collect();

        {
            let mut last = self.last_app_ids.lock().await;
            *last = current_ids;
        }

        let payload = RunningAppsPayload {
            apps,
            timestamp: timestamp_millis(),
        };
        self.app_handle
            .emit(EVENT_NAME, payload)
            .map_err(|e| format!("发送事件失败: {}", e))
    }
}

fn timestamp_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or_default()
}
