// 历史记录命令
// 参考 skills-manage 的状态观察表设计

use crate::db_v2::{GameOperation, SyncHistory, TenantId, V2Error};

/// 获取同步历史
#[tauri::command]
pub async fn get_sync_history(
    platform: String,
    user_id: String,
    days: u32,
) -> Result<Vec<SyncHistory>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.history();
    ops.get_sync_history(&tenant, days).await
}

/// 获取游戏操作历史
#[tauri::command]
pub async fn get_game_operation_history(
    platform: String,
    user_id: String,
    app_id: Option<i64>,
    limit: u32,
) -> Result<Vec<GameOperation>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.history();
    ops.get_game_operations(&tenant, app_id, limit).await
}

/// 清理旧历史记录
#[tauri::command]
pub async fn clear_old_history(
    platform: String,
    user_id: String,
    days: u32,
) -> Result<ClearHistoryResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let cutoff = (chrono::Utc::now() - chrono::Duration::days(days as i64)).to_rfc3339();

    // 清理游戏操作历史
    let game_ops_deleted = sqlx::query(
        "DELETE FROM game_operations WHERE platform = ? AND user_id = ? AND operated_at < ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .bind(&cutoff)
    .execute(db.pool())
    .await
    .map_err(|e| format!("Failed to clear game operations: {}", e))?
    .rows_affected();

    // 清理同步历史
    let sync_history_deleted = sqlx::query(
        "DELETE FROM sync_history WHERE platform = ? AND user_id = ? AND started_at < ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .bind(&cutoff)
    .execute(db.pool())
    .await
    .map_err(|e| format!("Failed to clear sync history: {}", e))?
    .rows_affected();

    Ok(ClearHistoryResult {
        game_ops_deleted: game_ops_deleted as i64,
        sync_history_deleted: sync_history_deleted as i64,
        cleared_at: chrono::Utc::now().to_rfc3339()})
}

#[derive(Debug, serde::Serialize)]
pub struct ClearHistoryResult {
    pub game_ops_deleted: i64,
    pub sync_history_deleted: i64,
    pub cleared_at: String}