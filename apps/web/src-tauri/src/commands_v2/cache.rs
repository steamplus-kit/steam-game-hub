// 缓存管理命令
// 参考 skills-manage 的 marketplace.rs 缓存策略

use crate::db_v2::{GameDetailsCache, AIAnalysisCache, V2Error};

/// 获取游戏详情缓存
#[tauri::command]
pub async fn get_cached_game_details(
    app_id: i64,
    force_refresh: bool,
) -> Result<Option<GameDetailsCache>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.cache();
    ops.get_game_details(app_id, force_refresh).await
}

/// 更新游戏详情缓存
#[tauri::command]
pub async fn update_game_details_cache(
    app_id: i64,
    details: GameDetailsCache,
) -> Result<(), V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.cache();
    ops.update_game_details(app_id, &details).await
}

/// 清理过期缓存
#[tauri::command]
pub async fn clear_expired_cache(
) -> Result<ClearCacheResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.cache();
    let cleared = ops.clear_expired().await?;

    Ok(ClearCacheResult {
        cleared_count: cleared,
        cleared_at: chrono::Utc::now().to_rfc3339()})
}

/// 获取 AI 分析缓存
#[tauri::command]
pub async fn get_cached_ai_analysis(
    analysis_type: String,
    game_ids: Vec<i64>,
) -> Result<Option<AIAnalysisCache>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.cache();
    ops.get_ai_analysis(&analysis_type, &game_ids).await
}

/// 保存 AI 分析缓存
#[tauri::command]
pub async fn save_ai_analysis_cache(
    analysis_type: String,
    game_ids: Vec<i64>,
    result: String,
    provider: String,
    model: Option<String>,
    tokens_used: Option<i64>,
) -> Result<String, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let ops = db.cache();
    ops.save_ai_analysis(
        &analysis_type,
        &game_ids,
        &result,
        &provider,
        model.as_deref(),
        tokens_used,
    ).await
}

/// 获取缓存统计
#[tauri::command]
pub async fn get_cache_stats(
) -> Result<CacheStats, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    // 统计游戏详情缓存数量
    let game_cache_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM game_details_cache"
    )
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to count game cache: {}", e))?;

    // 统计 AI 缓存数量
    let ai_cache_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM ai_analysis_cache"
    )
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to count AI cache: {}", e))?;

    // 统计过期缓存数量
    let expired_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM game_details_cache WHERE cache_expires_at < ?"
    )
    .bind(&chrono::Utc::now().to_rfc3339())
    .fetch_one(db.pool())
    .await
    .map_err(|e| format!("Failed to count expired cache: {}", e))?;

    Ok(CacheStats {
        game_cache_count: game_cache_count.0,
        ai_cache_count: ai_cache_count.0,
        expired_count: expired_count.0})
}

#[derive(Debug, serde::Serialize)]
pub struct ClearCacheResult {
    pub cleared_count: i64,
    pub cleared_at: String}

#[derive(Debug, serde::Serialize)]
pub struct CacheStats {
    pub game_cache_count: i64,
    pub ai_cache_count: i64,
    pub expired_count: i64}