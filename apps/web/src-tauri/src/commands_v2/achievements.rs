// 成就命令
use crate::db_v2::{Achievement, ImportResult, TenantId, V2Error};

/// 获取成就列表
#[tauri::command]
pub async fn get_achievements(
    platform: String,
    user_id: String,
    app_id: i64,
) -> Result<Vec<Achievement>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.achievements().get_achievements(&tenant, app_id).await
}

/// 导入成就
#[tauri::command]
pub async fn import_achievements(
    platform: String,
    user_id: String,
    app_id: i64,
    achievements: Vec<serde_json::Value>,
) -> Result<ImportResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.achievements().import_achievements(&tenant, app_id, achievements).await
}
