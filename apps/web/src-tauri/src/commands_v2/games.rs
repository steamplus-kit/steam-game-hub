// 游戏管理命令
// 参考 skills-manage 的 skills.rs 模块化设计

use crate::db_v2::{Game, GameFilters, ImportResult, TenantId, V2Error};

/// 获取游戏列表
#[tauri::command]
pub async fn get_games(
    platform: String,
    user_id: String,
    filters: Option<GameFilters>,
) -> Result<Vec<Game>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.games();
    ops.get_games(&tenant, filters).await
}

/// 导入游戏
#[tauri::command]
pub async fn import_games(
    platform: String,
    user_id: String,
    games: Vec<serde_json::Value>,
    source: String,
) -> Result<ImportResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.games();
    ops.import_games(&tenant, games, &source).await
}

/// 更新游戏
#[tauri::command]
pub async fn update_game(
    platform: String,
    user_id: String,
    app_id: i64,
    updates: std::collections::HashMap<String, serde_json::Value>,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.games();
    ops.update_game(&tenant, app_id, updates).await
}

/// 切换收藏状态
#[tauri::command]
pub async fn toggle_favorite(
    platform: String,
    user_id: String,
    app_id: i64,
) -> Result<bool, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.games();
    ops.toggle_favorite(&tenant, app_id).await
}

/// 删除游戏
#[tauri::command]
pub async fn delete_game(
    platform: String,
    user_id: String,
    app_id: i64,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    // 记录操作历史
    let history_ops = db.history();
    history_ops.record_game_deletion(&tenant, app_id).await?;

    // 删除游戏
    sqlx::query(
        "DELETE FROM games WHERE platform = ? AND user_id = ? AND app_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .bind(app_id)
    .execute(db.pool())
    .await
    .map_err(|e| format!("Failed to delete game: {}", e))?;

    Ok(())
}

/// 获取游戏统计
#[tauri::command]
pub async fn get_game_stats(
    platform: String,
    user_id: String,
) -> Result<GameStats, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    // 统计总数
    let total: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM games WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to count games: {}", e))?;

    // 统计收藏数
    let favorites: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM games WHERE platform = ? AND user_id = ? AND is_favorite = 1"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to count favorites: {}", e))?;

    // 统计总时长
    let total_playtime: (i64,) = sqlx::query_as(
        "SELECT SUM(playtime_forever) FROM games WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to sum playtime: {}", e))?;

    Ok(GameStats {
        total: total.0,
        favorites: favorites.0,
        total_playtime: total_playtime.0})
}

#[derive(Debug, serde::Serialize)]
pub struct GameStats {
    pub total: i64,
    pub favorites: i64,
    pub total_playtime: i64}