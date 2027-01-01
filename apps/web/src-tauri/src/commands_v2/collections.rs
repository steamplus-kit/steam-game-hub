// 收藏分组命令
use crate::db_v2::{Collection, TenantId, V2Error};

/// 获取收藏分组列表
#[tauri::command]
pub async fn get_collections(
    platform: String,
    user_id: String,
) -> Result<Vec<Collection>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.collections().get_collections(&tenant).await
}

/// 创建或更新收藏分组
#[tauri::command]
pub async fn upsert_collection(
    platform: String,
    user_id: String,
    id: String,
    name: String,
    description: Option<String>,
    icon: Option<String>,
    color: Option<String>,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.collections()
        .create_collection(&tenant, &id, &name, description.as_deref(), icon.as_deref(), color.as_deref())
        .await
}

/// 删除收藏分组
#[tauri::command]
pub async fn delete_collection(
    platform: String,
    user_id: String,
    id: String,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    db.collections().delete_collection(&tenant, &id).await
}

/// 添加游戏到收藏分组
#[tauri::command]
pub async fn add_game_to_collection(
    collection_id: String,
    app_id: i64,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    db.collections().add_game_to_collection(&collection_id, app_id).await
}

/// 从收藏分组移除游戏
#[tauri::command]
pub async fn remove_game_from_collection(
    collection_id: String,
    app_id: i64,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    db.collections().remove_game_from_collection(&collection_id, app_id).await
}

/// 获取收藏分组内的游戏 ID
#[tauri::command]
pub async fn get_collection_games(
    collection_id: String,
) -> Result<Vec<i64>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    db.collections().get_collection_games(&collection_id).await
}
