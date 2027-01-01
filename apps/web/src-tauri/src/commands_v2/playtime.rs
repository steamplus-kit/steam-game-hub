// 游戏时长命令
use crate::db_v2::{ImportResult, PlaytimeRecord, TenantId, V2Error};

/// 获取时长记录
#[tauri::command]
pub async fn get_playtime_records(
    platform: String,
    user_id: String,
    app_id: Option<i64>,
    limit: Option<i64>,
) -> Result<Vec<PlaytimeRecord>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.playtime().get_playtime_records(&tenant, app_id, limit).await
}

/// 导入时长记录
#[tauri::command]
pub async fn import_playtime_records(
    platform: String,
    user_id: String,
    records: Vec<serde_json::Value>,
) -> Result<ImportResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.playtime().import_playtime_records(&tenant, records).await
}
