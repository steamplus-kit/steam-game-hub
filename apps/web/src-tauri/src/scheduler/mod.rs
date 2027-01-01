pub mod progress;

use std::{
    collections::{HashMap, VecDeque},
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use chrono::{Datelike, Timelike};
use tauri::{AppHandle, Emitter};
use tokio::{
    sync::{Mutex, Notify},
    task::JoinHandle,
    time::Duration,
};

use crate::commands::SteamApiRequestParams;

use self::progress::{infer_progress, ProgressSnapshot};

const POLL_INTERVAL: Duration = Duration::from_secs(30);
const MAX_CONSECUTIVE_POLL_FAILURES: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum IdleState {
    Idle,
    Running,
    Polling,
    Switching,
    Paused,
    Completed,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IdleStatus {
    pub state: IdleState,
    pub current_app_id: Option<u32>,
    pub queue_length: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdleProgressPayload {
    pub appid: u32,
    pub name: Option<String>,
    pub badge_level: usize,
    pub cards_dropped: usize,
    pub cards_remaining: usize,
    pub total_cards: usize,
    pub estimated_time_remaining: u64,
    pub is_completed: bool,
    pub is_stalled: bool,
    pub progress: u8,
    pub queue_index: usize,
    pub queue_length: usize,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdleCompletedPayload {
    pub appid: u32,
    pub name: Option<String>,
    pub cards_dropped: usize,
    pub total_cards: usize,
    pub queue_index: usize,
    pub queue_length: usize,
    pub all_completed: bool,
    pub total_completed: usize,
    pub total_count: usize,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdleErrorPayload {
    pub appid: Option<u32>,
    pub code: Option<String>,
    pub message: String,
    pub recoverable: bool,
    pub timestamp: u64,
}

#[derive(Debug, Clone)]
struct SteamCredentials {
    steam_id: String,
    api_key: String,
}

#[derive(Debug)]
struct SchedulerInner {
    queue: VecDeque<u32>,
    current_appid: Option<u32>,
    state: IdleState,
    total_count: usize,
    total_completed: usize,
    credentials: Option<SteamCredentials>,
    progress_snapshots: HashMap<u32, ProgressSnapshot>,
    poll_failures: usize,
    poll_handle: Option<JoinHandle<()>>,
    /// 用于通知轮询循环状态已变化，立即唤醒
    state_notify: Arc<Notify>,
}

impl Default for SchedulerInner {
    fn default() -> Self {
        Self {
            queue: VecDeque::new(),
            current_appid: None,
            state: IdleState::Idle,
            total_count: 0,
            total_completed: 0,
            credentials: None,
            progress_snapshots: HashMap::new(),
            poll_failures: 0,
            poll_handle: None,
            state_notify: Arc::new(Notify::new()),
        }
    }
}

#[derive(Clone)]
pub struct IdleScheduler {
    app_handle: AppHandle,
    inner: Arc<Mutex<SchedulerInner>>,
}

#[derive(Debug, Clone)]
struct PollTarget {
    appid: u32,
    credentials: Option<SteamCredentials>,
    queue_index: usize,
    queue_length: usize,
}

impl IdleScheduler {
    pub fn new(app_handle: AppHandle) -> Self {
        Self {
            app_handle,
            inner: Arc::new(Mutex::new(SchedulerInner::default())),
        }
    }

    pub async fn start_batch(
        &self,
        appids: Vec<u32>,
        steam_id: Option<String>,
        api_key: Option<String>,
    ) -> Result<(), String> {
        let appids: Vec<u32> = appids.into_iter().filter(|appid| *appid != 0).collect();
        if appids.is_empty() {
            return Err("Card farming queue is empty. Select at least one game.".into());
        }

        let (current_appid, previous_handle) = {
            let mut inner = self.inner.lock().await;
            if matches!(
                inner.state,
                IdleState::Running | IdleState::Polling | IdleState::Switching | IdleState::Paused
            ) {
                return Err("Batch card farming is already running.".into());
            }

            let previous_handle = inner.poll_handle.take();
            inner.queue = appids.into();
            inner.current_appid = inner.queue.pop_front();
            inner.state = IdleState::Running;
            inner.total_count = inner.queue.len() + inner.current_appid.iter().count();
            inner.total_completed = 0;
            inner.progress_snapshots.clear();
            inner.poll_failures = 0;
            inner.credentials = match (steam_id, api_key) {
                (Some(steam_id), Some(api_key)) if !steam_id.is_empty() && !api_key.is_empty() => {
                    Some(SteamCredentials { steam_id, api_key })
                }
                _ => None,
            };
            (inner.current_appid, previous_handle)
        };

        if let Some(handle) = previous_handle {
            handle.abort();
        }

        let Some(appid) = current_appid else {
            return Err("Card farming queue is empty. Select at least one game.".into());
        };

        if let Err(error) = crate::idle_control::start_game(appid).await {
            self.emit_error(Some(appid), Some("START_FAILED"), error.clone(), false);
            let mut inner = self.inner.lock().await;
            inner.state = IdleState::Error;
            return Err(error);
        }

        let scheduler = self.clone();
        let handle = tokio::spawn(async move {
            scheduler.poll_loop().await;
        });

        let mut inner = self.inner.lock().await;
        inner.poll_handle = Some(handle);
        Ok(())
    }

    pub async fn pause(&self) -> Result<(), String> {
        let inner = self.inner.lock().await;
        if matches!(inner.state, IdleState::Idle | IdleState::Completed) {
            return Err("No running batch card farming task to pause.".into());
        }
        drop(inner);

        let mut inner = self.inner.lock().await;
        inner.state = IdleState::Paused;
        // 通知轮询循环状态已变化
        inner.state_notify.notify_one();
        Ok(())
    }

    pub async fn resume(&self) -> Result<(), String> {
        let mut inner = self.inner.lock().await;
        if inner.state != IdleState::Paused {
            return Err("Batch card farming is not paused.".into());
        }
        inner.state = IdleState::Running;
        // 通知轮询循环状态已变化
        inner.state_notify.notify_one();
        Ok(())
    }

    pub async fn cancel(&self) -> Result<(), String> {
        let (current_appid, handle) = {
            let mut inner = self.inner.lock().await;
            let current_appid = inner.current_appid.take();
            let handle = inner.poll_handle.take();
            inner.queue.clear();
            inner.state = IdleState::Idle;
            inner.total_count = 0;
            inner.total_completed = 0;
            inner.poll_failures = 0;
            inner.progress_snapshots.clear();
            // 通知轮询循环状态已变化
            inner.state_notify.notify_one();
            (current_appid, handle)
        };

        if let Some(handle) = handle {
            handle.abort();
        }

        if let Some(appid) = current_appid {
            crate::idle_control::stop_game(appid).await?;
        }

        Ok(())
    }

    pub async fn status(&self) -> IdleStatus {
        let inner = self.inner.lock().await;
        IdleStatus {
            state: inner.state,
            current_app_id: inner.current_appid,
            queue_length: inner.queue.len(),
        }
    }

    async fn poll_loop(&self) {
        loop {
            // 获取状态通知的引用
            let notify = {
                let inner = self.inner.lock().await;
                inner.state_notify.clone()
            };

            // 使用 tokio::select! 同时监听定时器和状态变化
            // 当状态变化时（如 resume/cancel），立即唤醒检查
            tokio::select! {
                _ = tokio::time::sleep(POLL_INTERVAL) => {
                    // 定时器到期，继续轮询
                }
                _ = notify.notified() => {
                    // 状态已变化，立即检查
                }
            }

            let Some(target) = self.prepare_poll().await else {
                break;
            };

            let Some(credentials) = target.credentials.clone() else {
                self.emit_error(
                    Some(target.appid),
                    Some("MISSING_STEAM_CREDENTIALS"),
                    "Steam API credentials are not configured; progress polling is waiting for credentials."
                        .into(),
                    true,
                );
                continue;
            };

            let result = self.poll_badges(target.clone(), credentials).await;
            if let Err(error) = result {
                let should_pause = self.record_poll_failure().await;
                self.emit_error(
                    Some(target.appid),
                    Some("POLL_FAILED"),
                    error,
                    !should_pause,
                );

                if should_pause {
                    let mut inner = self.inner.lock().await;
                    inner.state = IdleState::Paused;
                }
            }
        }
    }

    async fn prepare_poll(&self) -> Option<PollTarget> {
        let mut inner = self.inner.lock().await;
        match inner.state {
            IdleState::Idle | IdleState::Completed | IdleState::Error => None,
            IdleState::Paused => None,
            _ => {
                inner.state = IdleState::Polling;
                let appid = inner.current_appid?;
                Some(PollTarget {
                    appid,
                    credentials: inner.credentials.clone(),
                    queue_index: inner.total_completed,
                    queue_length: inner.total_count,
                })
            }
        }
    }

    async fn poll_badges(
        &self,
        target: PollTarget,
        credentials: SteamCredentials,
    ) -> Result<(), String> {
        let response = crate::steam_api::request(&self.app_handle, SteamApiRequestParams {
            interface: "IPlayerService".into(),
            method: "GetBadges".into(),
            version: 1,
            params: serde_json::json!({ "steamid": credentials.steam_id }),
            api_key: credentials.api_key,
        })
        .await?;

        let previous = {
            let inner = self.inner.lock().await;
            inner.progress_snapshots.get(&target.appid).cloned()
        };
        let progress = infer_progress(&response, target.appid, previous);

        {
            let mut inner = self.inner.lock().await;
            inner.progress_snapshots.insert(
                target.appid,
                ProgressSnapshot {
                    cards_dropped: progress.cards_dropped,
                    no_change_count: progress.no_change_count,
                },
            );
            inner.poll_failures = 0;
            if inner.state == IdleState::Polling {
                inner.state = IdleState::Running;
            }
        }

        self.emit_progress(IdleProgressPayload {
            appid: progress.appid,
            name: progress.name.clone(),
            badge_level: progress.badge_level,
            cards_dropped: progress.cards_dropped,
            cards_remaining: progress.cards_remaining,
            total_cards: progress.total_cards,
            estimated_time_remaining: progress.estimated_time_remaining,
            is_completed: progress.is_completed,
            is_stalled: progress.is_stalled,
            progress: progress.progress,
            queue_index: target.queue_index,
            queue_length: target.queue_length,
            timestamp: timestamp_millis(),
        });

        if progress.is_completed || progress.is_stalled {
            self.switch_to_next(
                target.appid,
                progress.name,
                progress.cards_dropped,
                progress.total_cards,
            )
            .await;
        }

        Ok(())
    }

    async fn record_poll_failure(&self) -> bool {
        let mut inner = self.inner.lock().await;
        inner.poll_failures = inner.poll_failures.saturating_add(1);
        inner.poll_failures >= MAX_CONSECUTIVE_POLL_FAILURES
    }

    async fn switch_to_next(
        &self,
        completed_appid: u32,
        name: Option<String>,
        cards_dropped: usize,
        total_cards: usize,
    ) {
        {
            let mut inner = self.inner.lock().await;
            inner.state = IdleState::Switching;
        }

        if let Err(error) = crate::idle_control::stop_game(completed_appid).await {
            self.emit_error(Some(completed_appid), Some("STOP_FAILED"), error, true);
        }

        let (next_appid, completed_payload) = {
            let mut inner = self.inner.lock().await;
            inner.total_completed = inner.total_completed.saturating_add(1);
            let next_appid = inner.queue.pop_front();
            inner.current_appid = next_appid;
            let all_completed = next_appid.is_none();
            inner.state = if all_completed {
                IdleState::Completed
            } else {
                IdleState::Running
            };

            (
                next_appid,
                IdleCompletedPayload {
                    appid: completed_appid,
                    name,
                    cards_dropped,
                    total_cards,
                    queue_index: inner.total_completed.saturating_sub(1),
                    queue_length: inner.total_count,
                    all_completed,
                    total_completed: inner.total_completed,
                    total_count: inner.total_count,
                    timestamp: timestamp_millis(),
                },
            )
        };

        self.emit_completed(completed_payload);

        if let Some(appid) = next_appid {
            if let Err(error) = crate::idle_control::start_game(appid).await {
                self.emit_error(Some(appid), Some("START_FAILED"), error, false);
                let mut inner = self.inner.lock().await;
                inner.state = IdleState::Error;
            }
        }
    }

    fn emit_progress(&self, payload: IdleProgressPayload) {
        let _ = self.app_handle.emit("idle:progress", payload);
    }

    fn emit_completed(&self, payload: IdleCompletedPayload) {
        let _ = self.app_handle.emit("idle:completed", payload);
    }

    fn emit_error(
        &self,
        appid: Option<u32>,
        code: Option<&str>,
        message: String,
        recoverable: bool,
    ) {
        let _ = self.app_handle.emit(
            "idle:error",
            IdleErrorPayload {
                appid,
                code: code.map(ToOwned::to_owned),
                message,
                recoverable,
                timestamp: timestamp_millis(),
            },
        );
    }
}

fn timestamp_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

// ═══ 数据库维护调度器 ═══

/// 数据库维护配置（从 AppConfig 同步）
#[derive(Debug, Clone)]
pub struct MaintenanceConfig {
    /// 是否启用自动维护
    pub enabled: bool,
    /// 维护执行时间（小时，0-23）
    pub hour: u32,
    /// 是否执行 VACUUM（每月）
    pub vacuum: bool,
    /// 是否执行 ANALYZE（每周）
    pub analyze: bool,
    /// 是否执行完整性检查（每周）
    pub integrity_check: bool,
}

impl Default for MaintenanceConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            hour: 3,
            vacuum: true,
            analyze: true,
            integrity_check: true,
        }
    }
}

/// 数据库维护调度器
/// 定期执行数据库维护任务，确保数据库性能和健康
pub struct DatabaseMaintenanceScheduler {
    handle: Option<JoinHandle<()>>,
    config: MaintenanceConfig,
}

impl DatabaseMaintenanceScheduler {
    pub fn new() -> Self {
        Self {
            handle: None,
            config: MaintenanceConfig::default(),
        }
    }
    
    /// 更新配置
    pub fn update_config(&mut self, config: MaintenanceConfig) {
        self.config = config;
        tracing::info!("Database maintenance config updated: {:?}", self.config);
        
        // 如果禁用了维护，停止调度器
        if !self.config.enabled {
            self.stop();
        }
    }
    
    /// 获取当前配置
    pub fn get_config(&self) -> &MaintenanceConfig {
        &self.config
    }
    
    /// 启动维护调度器
    pub fn start(&mut self) {
        if self.handle.is_some() {
            tracing::warn!("Database maintenance scheduler already running");
            return;
        }
        
        if !self.config.enabled {
            tracing::info!("Database maintenance scheduler is disabled");
            return;
        }
        
        let config = self.config.clone();
        let handle = tokio::spawn(async move {
            tracing::info!("✅ Database maintenance scheduler started (hour: {})", config.hour);
            
            loop {
                // 等待1小时
                tokio::time::sleep(Duration::from_secs(3600)).await;
                
                // 检查当前时间
                let now = chrono::Local::now();
                let hour = now.hour();
                
                // 在配置的时间执行维护任务
                if hour == config.hour {
                    tracing::info!("🔧 Starting scheduled database maintenance...");
                    
                    // 执行 WAL 检查点（每日）
                    if let Err(e) = crate::db::perform_checkpoint() {
                        tracing::error!("Daily WAL checkpoint failed: {}", e);
                    }
                    
                    // 每周日执行配置的维护任务
                    let weekday = now.weekday();
                    if weekday == chrono::Weekday::Sun {
                        if config.analyze {
                            if let Err(e) = crate::db::perform_analyze() {
                                tracing::error!("Weekly ANALYZE failed: {}", e);
                            }
                        }
                        
                        if config.integrity_check {
                            match crate::db::perform_integrity_check() {
                                Ok(true) => tracing::info!("✅ Weekly integrity check passed"),
                                Ok(false) => tracing::error!("❌ Weekly integrity check failed"),
                                Err(e) => tracing::error!("Integrity check error: {}", e),
                            }
                        }
                    }
                    
                    // 每月1号执行 VACUUM
                    let day = now.day();
                    if day == 1 && config.vacuum {
                        if let Err(e) = crate::db::perform_vacuum() {
                            tracing::error!("Monthly VACUUM failed: {}", e);
                        } else {
                            tracing::info!("✅ Monthly VACUUM completed");
                        }
                    }
                    
                    tracing::info!("✅ Scheduled database maintenance completed");
                }
            }
        });
        
        self.handle = Some(handle);
    }
    
    /// 停止维护调度器
    pub fn stop(&mut self) {
        if let Some(handle) = self.handle.take() {
            handle.abort();
            tracing::info!("🛑 Database maintenance scheduler stopped");
        }
    }
    
    /// 重启维护调度器（配置更新后调用）
    pub fn restart(&mut self) {
        self.stop();
        if self.config.enabled {
            self.start();
        }
    }
}

impl Drop for DatabaseMaintenanceScheduler {
    fn drop(&mut self) {
        self.stop();
    }
}
