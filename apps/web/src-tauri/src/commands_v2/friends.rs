// 好友命令
use crate::db_v2::{Friend, ImportResult, TenantId, V2Error};

/// 获取好友列表
#[tauri::command]
pub async fn get_friends(
    platform: String,
    user_id: String,
    limit: Option<i64>,
) -> Result<Vec<Friend>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.friends().get_friends(&tenant, limit).await
}

/// 导入好友
#[tauri::command]
pub async fn import_friends(
    platform: String,
    user_id: String,
    friends: Vec<serde_json::Value>,
) -> Result<ImportResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.friends().import_friends(&tenant, friends).await
}
