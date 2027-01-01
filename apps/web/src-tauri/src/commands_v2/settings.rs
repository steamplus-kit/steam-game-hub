// 设置管理命令
// 参考 skills-manage 的 settings.rs

use crate::db_v2::{TenantId, V2Error};
use std::collections::HashMap;

/// 获取设置
#[tauri::command]
pub async fn get_setting(
    platform: String,
    user_id: String,
    key: String,
) -> Result<Option<String>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.settings();
    ops.get_setting(&tenant, &key).await
}

/// 设置值
#[tauri::command]
pub async fn set_setting(
    platform: String,
    user_id: String,
    key: String,
    value: String,
    is_encrypted: bool,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.settings();
    ops.set_setting(&tenant, &key, &value, is_encrypted).await
}

/// 获取所有设置
#[tauri::command]
pub async fn get_all_settings(
    platform: String,
    user_id: String,
) -> Result<HashMap<String, String>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.settings();
    ops.get_all_settings(&tenant).await
}

/// 删除设置
#[tauri::command]
pub async fn delete_setting(
    platform: String,
    user_id: String,
    key: String,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    sqlx::query(
        "DELETE FROM user_settings WHERE platform = ? AND user_id = ? AND key = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .bind(&key)
    .execute(db.pool())
    .await
    .map_err(|e| format!("Failed to delete setting: {}", e))?;

    Ok(())
}