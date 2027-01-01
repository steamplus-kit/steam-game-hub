// 通知历史管理命令
//
// 前端通过 invoke 调用这些命令，在 Tauri 端操作 SQLite 中的 notification_history 表。
// Web 端（非 Tauri）不调用这些命令，改用 IndexedDB 持久化（见前端 repository）。
//
// 命令参数沿用 V2 模式：platform + user_id 作为租户标识。

use crate::db_v2::{InsertNotification, NotificationRecord, TenantId, V2Error};

/// 插入一条通知历史
#[tauri::command]
pub async fn insert_notification(
    platform: String,
    user_id: String,
    notification: InsertNotification,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.insert(&tenant, &notification).await
}

/// 批量插入通知历史
#[tauri::command]
pub async fn insert_notifications_batch(
    platform: String,
    user_id: String,
    notifications: Vec<InsertNotification>,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.insert_batch(&tenant, &notifications).await
}

/// 查询通知历史（按创建时间倒序）
#[tauri::command]
pub async fn list_notifications(
    platform: String,
    user_id: String,
    limit: Option<i64>,
) -> Result<Vec<NotificationRecord>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.list(&tenant, limit).await
}

/// 查询未读通知
#[tauri::command]
pub async fn list_unread_notifications(
    platform: String,
    user_id: String,
) -> Result<Vec<NotificationRecord>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.list_unread(&tenant).await
}

/// 统计未读数量
#[tauri::command]
pub async fn count_unread_notifications(
    platform: String,
    user_id: String,
) -> Result<i64, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.unread_count(&tenant).await
}

/// 标记单条为已读
#[tauri::command]
pub async fn mark_notification_read(
    platform: String,
    user_id: String,
    id: String,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.mark_read(&tenant, &id).await
}

/// 标记全部为已读
#[tauri::command]
pub async fn mark_all_notifications_read(
    platform: String,
    user_id: String,
) -> Result<u64, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.mark_all_read(&tenant).await
}

/// 删除单条通知
#[tauri::command]
pub async fn delete_notification(
    platform: String,
    user_id: String,
    id: String,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.delete(&tenant, &id).await
}

/// 清空当前租户的全部通知历史
#[tauri::command]
pub async fn clear_all_notifications(
    platform: String,
    user_id: String,
) -> Result<u64, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.clear_all(&tenant).await
}

/// 清理超出上限的旧通知（保留最近 N 条）
#[tauri::command]
pub async fn trim_notifications(
    platform: String,
    user_id: String,
    limit: i64,
) -> Result<u64, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.notifications();
    ops.trim_to_limit(&tenant, limit).await
}
