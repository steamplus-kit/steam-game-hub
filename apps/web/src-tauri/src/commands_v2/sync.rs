// 数据同步命令
// 参考 skills-manage 的 sync 相关命令

use crate::db_v2::{ImportResult, TenantId, V2Error};

/// 开始数据同步
#[tauri::command]
pub async fn start_sync(
    platform: String,
    user_id: String,
    sync_type: String,
) -> Result<SyncSession, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.history();

    // 记录同步开始
    let sync_id = ops.start_sync(&tenant, &sync_type).await?;

    Ok(SyncSession {
        sync_id,
        platform: platform.clone(),
        user_id: user_id.clone(),
        sync_type,
        started_at: chrono::Utc::now().to_rfc3339()})
}

/// 完成数据同步
#[tauri::command]
pub async fn complete_sync(
    sync_id: i64,
    records_processed: i64,
    records_added: i64,
    records_updated: i64,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.history();
    ops.complete_sync(sync_id, records_processed, records_added, records_updated).await
}

/// 失败数据同步
#[tauri::command]
pub async fn fail_sync(
    sync_id: i64,
    error_message: String,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.history();
    ops.fail_sync(sync_id, &error_message).await
}

/// 同步游戏数据
#[tauri::command]
pub async fn sync_games(
    platform: String,
    user_id: String,
    games: Vec<serde_json::Value>,
    source: String,
) -> Result<SyncResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    // 开始同步会话
    let history_ops = db.history();
    let sync_id = history_ops.start_sync(&tenant, "games").await?;

    // 导入游戏
    let game_ops = db.games();
    let result = game_ops.import_games(&tenant, games, &source).await;

    match result {
        Ok(import_result) => {
            // 完成同步
            history_ops.complete_sync(
                sync_id,
                import_result.total,
                import_result.added,
                import_result.updated,
            ).await?;

            Ok(SyncResult {
                success: true,
                sync_id,
                import_result,
                message: "Sync completed successfully".to_string()})
        }
        Err(e) => {
            // 记录失败
            history_ops.fail_sync(sync_id, &e.to_string()).await?;
            Err(e)
        }
    }
}

/// 同步交易数据
#[tauri::command]
pub async fn sync_transactions(
    platform: String,
    user_id: String,
    transactions: Vec<serde_json::Value>,
) -> Result<SyncResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    // 开始同步会话
    let history_ops = db.history();
    let sync_id = history_ops.start_sync(&tenant, "transactions").await?;

    // 导入交易
    let tx_ops = db.transactions();
    let result = tx_ops.import_transactions(&tenant, transactions).await;

    match result {
        Ok(import_result) => {
            // 完成同步
            history_ops.complete_sync(
                sync_id,
                import_result.total,
                import_result.added,
                import_result.updated,
            ).await?;

            Ok(SyncResult {
                success: true,
                sync_id,
                import_result,
                message: "Sync completed successfully".to_string()})
        }
        Err(e) => {
            // 记录失败
            history_ops.fail_sync(sync_id, &e.to_string()).await?;
            Err(e)
        }
    }
}

#[derive(Debug, serde::Serialize)]
pub struct SyncSession {
    pub sync_id: i64,
    pub platform: String,
    pub user_id: String,
    pub sync_type: String,
    pub started_at: String}

#[derive(Debug, serde::Serialize)]
pub struct SyncResult {
    pub success: bool,
    pub sync_id: i64,
    pub import_result: ImportResult,
    pub message: String}