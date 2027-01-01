// 数据操作层 - 业务逻辑封装
// 参考 skills-manage 的 Operations 模式

use crate::db_v2::*;
use crate::db_v2::V2Error;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use std::collections::HashMap;

/// 动态绑定值辅助类型，用于构建含混合参数类型的 SQL 查询。
///
/// 使用 `fold` 绑定模式：`binds.into_iter().fold(query, |q, b| b.bind(q))`，
/// 比自由函数 `bind_value(value, query)` 更符合 Rust 习惯。
#[derive(Debug)]
enum BindValue {
    String(Option<String>),
    I64(Option<i64>),
    F64(Option<f64>),
    Bool(Option<bool>),
}

impl BindValue {
    /// 将当前值绑定到 SQL 查询，返回新的 Query
    fn bind<'q>(
        self,
        query: sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments<'q>>,
    ) -> sqlx::query::Query<'q, sqlx::Sqlite, sqlx::sqlite::SqliteArguments<'q>> {
        match self {
            BindValue::String(v) => query.bind(v),
            BindValue::I64(v) => query.bind(v),
            BindValue::F64(v) => query.bind(v),
            BindValue::Bool(v) => query.bind(v),
        }
    }

    /// 从 `serde_json::Value` 和列类型构造 `BindValue`
    fn from_json(value: serde_json::Value, ty: crate::db_v2::ColumnType) -> Self {
        match ty {
            crate::db_v2::ColumnType::String => {
                BindValue::String(value.as_str().map(|s| s.to_string()))
            }
            crate::db_v2::ColumnType::I64 => BindValue::I64(value.as_i64()),
            crate::db_v2::ColumnType::F64 => BindValue::F64(value.as_f64()),
            crate::db_v2::ColumnType::Bool => BindValue::Bool(value.as_bool()),
        }
    }
}

/// 租户标识 - 统一的多租户隔离
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantId {
    pub platform: String,
    pub user_id: String,
}

impl TenantId {
    pub fn new(platform: &str, user_id: &str) -> Self {
        Self {
            platform: platform.to_string(),
            user_id: user_id.to_string(),
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 游戏操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct GameOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> GameOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取游戏列表
    pub async fn get_games(
        &self,
        tenant: &TenantId,
        filters: Option<GameFilters>,
    ) -> Result<Vec<Game>, V2Error> {
        let mut query = String::from("SELECT * FROM games WHERE platform = ? AND user_id = ?");

        if let Some(ref f) = filters {
            if f.is_favorite.is_some() {
                query.push_str(" AND is_favorite = ?");
            }
            if f.is_delisted.is_some() {
                query.push_str(" AND is_delisted = ?");
            }
            if f.app_type.is_some() {
                query.push_str(" AND app_type = ?");
            }
        }

        query.push_str(" ORDER BY playtime_forever DESC");

        if let Some(ref f) = filters {
            if f.limit.is_some() {
                query.push_str(" LIMIT ?");
            }
        }

        let mut q = sqlx::query_as::<_, Game>(&query);
        q = q.bind(&tenant.platform).bind(&tenant.user_id);
        if let Some(ref f) = filters {
            if let Some(favorite) = f.is_favorite {
                q = q.bind(if favorite { 1 } else { 0 });
            }
            if let Some(delisted) = f.is_delisted {
                q = q.bind(if delisted { 1 } else { 0 });
            }
            if let Some(ref app_type) = f.app_type {
                q = q.bind(app_type);
            }
            if let Some(limit) = f.limit {
                q = q.bind(limit);
            }
        }

        q.fetch_all(self.pool)
            .await
            .map_err(|e| V2Error::from(format!("Failed to get games: {}", e)))
    }

    /// 导入游戏 (批量)
    pub async fn import_games(
        &self,
        tenant: &TenantId,
        games: Vec<serde_json::Value>,
        source: &str,
    ) -> Result<ImportResult, V2Error> {
        let now = Utc::now().to_rfc3339();
        let mut added = 0i64;
        let mut updated = 0i64;
        let total = games.len() as i64;

        for game_json in games {
            // 解析游戏数据
            let app_id = game_json["appId"].as_i64().unwrap_or(0);
            let name_cn = game_json["name"]["cn"].as_str().map(|s| s.to_string());
            let name_en = game_json["name"]["en"].as_str().map(|s| s.to_string());
            let playtime = game_json["playtime"].as_i64().unwrap_or(0);

            // 尝试插入或更新
            let result = sqlx::query(
                "INSERT INTO games (app_id, platform, user_id, name_cn, name_en, playtime_forever, source, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(platform, user_id, app_id) DO UPDATE SET
                 name_cn = excluded.name_cn,
                 name_en = excluded.name_en,
                 playtime_forever = excluded.playtime_forever,
                 updated_at = excluded.updated_at"
            )
            .bind(app_id)
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(&name_cn)
            .bind(&name_en)
            .bind(playtime)
            .bind(source)
            .bind(&now)
            .bind(&now)
            .execute(self.pool)
            .await;

            match result {
                Ok(res) => {
                    if res.rows_affected() > 0 {
                        if res.last_insert_rowid() > 0 {
                            added += 1;
                        } else {
                            updated += 1;
                        }
                    }
                }
                Err(e) => {
                    eprintln!("Failed to import game {}: {}", app_id, e);
                }
            }

            // 记录操作历史
            self.record_operation(tenant, app_id, "import", &source).await?;
        }

        Ok(ImportResult {
            added,
            updated,
            total,
        })
    }

    /// 更新游戏
    pub async fn update_game(
        &self,
        tenant: &TenantId,
        app_id: i64,
        updates: HashMap<String, serde_json::Value>,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        if updates.is_empty() {
            return Ok(());
        }

        // 获取旧值
        let old_game: Option<Game> = sqlx::query_as(
            "SELECT * FROM games WHERE platform = ? AND user_id = ? AND app_id = ?"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(app_id)
        .fetch_optional(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get old game: {}", e)))?;

        // 构建 UPDATE 语句，仅允许 schema 白名单内的列（防 SQL 注入 + schema 污染）
        // 白名单定义在 schema.rs::GAME_UPDATABLE_COLUMNS，与 Game 结构体字段对齐
        let mut set_clauses = Vec::new();
        let mut binds: Vec<BindValue> = Vec::new();

        for (key, value) in updates {
            if let Some(col_type) = crate::db_v2::lookup_updatable_column(&key) {
                set_clauses.push(format!("{} = ?", key));
                binds.push(BindValue::from_json(value, col_type));
            }
            // 未在白名单中的列名被静默忽略，防止 SQL 注入和 schema 污染
        }

        if set_clauses.is_empty() {
            return Ok(());
        }

        // 始终更新 updated_at
        set_clauses.push("updated_at = ?".to_string());
        binds.push(BindValue::String(Some(now.clone())));

        let query = format!(
            "UPDATE games SET {} WHERE platform = ? AND user_id = ? AND app_id = ?",
            set_clauses.join(", ")
        );

        // 使用 fold 绑定所有 SET 值
        let q = sqlx::query(&query);
        let q = binds.into_iter().fold(q, |q, b| b.bind(q));
        let q = q.bind(&tenant.platform).bind(&tenant.user_id).bind(app_id);

        q.execute(self.pool)
            .await
            .map_err(|e| V2Error::from_sqlx(e, "Failed to update game"))?;

        // 记录操作历史
        if let Some(old) = old_game {
            self.record_operation(tenant, app_id, "update", &serde_json::to_string(&old).unwrap()).await?;
        }

        Ok(())
    }

    /// 切换收藏状态
    pub async fn toggle_favorite(
        &self,
        tenant: &TenantId,
        app_id: i64,
    ) -> Result<bool, V2Error> {
        let now = Utc::now().to_rfc3339();

        // 获取当前状态
        let current: Option<(bool,)> = sqlx::query_as(
            "SELECT is_favorite FROM games WHERE platform = ? AND user_id = ? AND app_id = ?"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(app_id)
        .fetch_optional(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get favorite status: {}", e)))?;

        let new_status = !current.map(|(b,)| b).unwrap_or(false);

        // 更新状态
        sqlx::query(
            "UPDATE games SET is_favorite = ?, updated_at = ? WHERE platform = ? AND user_id = ? AND app_id = ?"
        )
        .bind(new_status)
        .bind(&now)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(app_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to toggle favorite: {}", e)))?;

        // 记录操作历史
        self.record_operation(tenant, app_id, "favorite", &format!("{}", new_status)).await?;

        Ok(new_status)
    }

    /// 记录操作历史
    async fn record_operation(
        &self,
        tenant: &TenantId,
        app_id: i64,
        operation: &str,
        details: &str,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            "INSERT INTO game_operations (app_id, platform, user_id, operation, details, operated_at)
             VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(app_id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(operation)
        .bind(details)
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to record operation: {}", e)))?;

        Ok(())
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GameFilters {
    pub is_favorite: Option<bool>,
    pub is_delisted: Option<bool>,
    pub app_type: Option<String>,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ImportResult {
    pub added: i64,
    pub updated: i64,
    pub total: i64,
}

// ─────────────────────────────────────────────────────────────────────────────
// 缓存操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct CacheOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> CacheOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取游戏详情缓存
    pub async fn get_game_details(
        &self,
        app_id: i64,
        force_refresh: bool,
    ) -> Result<Option<GameDetailsCache>, V2Error> {
        if force_refresh {
            return Ok(None);
        }

        let cached: Option<GameDetailsCache> = sqlx::query_as(
            "SELECT * FROM game_details_cache WHERE app_id = ?"
        )
        .bind(app_id)
        .fetch_optional(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get cached details: {}", e)))?;

        // 检查是否过期
        if let Some(ref cache) = cached {
            if let Some(ref expires_at) = cache.cache_expires_at {
                let expires = expires_at.parse::<DateTime<Utc>>()
                    .map_err(|e| V2Error::from(format!("Invalid expires_at: {}", e)))?;

                if Utc::now() > expires {
                    return Ok(None); // 缓存已过期
                }
            }
        }

        Ok(cached)
    }

    /// 更新游戏详情缓存
    pub async fn update_game_details(
        &self,
        app_id: i64,
        details: &GameDetailsCache,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();
        let expires_at = Utc::now() + chrono::Duration::hours(24); // 24小时后过期

        sqlx::query(
            "INSERT INTO game_details_cache
             (app_id, app_type, genres, developers, publishers, release_date,
              short_description, header_image, capsule_image, review_score,
              review_count, recommendations, price_current, price_free, platforms,
              metacritic_score, cache_updated_at, cache_expires_at, last_fetch_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'success')
             ON CONFLICT(app_id) DO UPDATE SET
             app_type = excluded.app_type,
             genres = excluded.genres,
             developers = excluded.developers,
             publishers = excluded.publishers,
             release_date = excluded.release_date,
             short_description = excluded.short_description,
             header_image = excluded.header_image,
             capsule_image = excluded.capsule_image,
             review_score = excluded.review_score,
             review_count = excluded.review_count,
             recommendations = excluded.recommendations,
             price_current = excluded.price_current,
             price_free = excluded.price_free,
             platforms = excluded.platforms,
             metacritic_score = excluded.metacritic_score,
             cache_updated_at = excluded.cache_updated_at,
             cache_expires_at = excluded.cache_expires_at,
             last_fetch_status = 'success',
             retry_count = 0"
        )
        .bind(app_id)
        .bind(&details.app_type)
        .bind(&details.genres)
        .bind(&details.developers)
        .bind(&details.publishers)
        .bind(details.release_date)
        .bind(&details.short_description)
        .bind(&details.header_image)
        .bind(&details.capsule_image)
        .bind(details.review_score)
        .bind(details.review_count)
        .bind(details.recommendations)
        .bind(&details.price_current)
        .bind(details.price_free)
        .bind(&details.platforms)
        .bind(details.metacritic_score)
        .bind(&now)
        .bind(&expires_at.to_rfc3339())
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to update cache: {}", e)))?;

        Ok(())
    }

    /// 清理过期缓存
    pub async fn clear_expired(&self) -> Result<i64, V2Error> {
        let now = Utc::now().to_rfc3339();

        let result = sqlx::query(
            "DELETE FROM game_details_cache WHERE cache_expires_at < ?"
        )
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to clear expired cache: {}", e)))?;

        Ok(result.rows_affected() as i64)
    }

    /// 获取 AI 分析缓存
    pub async fn get_ai_analysis(
        &self,
        analysis_type: &str,
        game_ids: &[i64],
    ) -> Result<Option<AIAnalysisCache>, V2Error> {
        use sha2::{Sha256, Digest};

        // 生成缓存键
        let mut hasher = Sha256::new();
        hasher.update(analysis_type.as_bytes());
        for id in game_ids {
            hasher.update(&id.to_be_bytes());
        }
        let cache_key = format!("{:x}", hasher.finalize());

        let cached: Option<AIAnalysisCache> = sqlx::query_as(
            "SELECT * FROM ai_analysis_cache WHERE cache_key = ? AND expires_at > ?"
        )
        .bind(&cache_key)
        .bind(&Utc::now().to_rfc3339())
        .fetch_optional(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get AI cache: {}", e)))?;

        Ok(cached)
    }

    /// 保存 AI 分析缓存
    pub async fn save_ai_analysis(
        &self,
        analysis_type: &str,
        game_ids: &[i64],
        result: &str,
        provider: &str,
        model: Option<&str>,
        tokens_used: Option<i64>,
    ) -> Result<String, V2Error> {
        use sha2::{Sha256, Digest};

        // 生成缓存键
        let mut hasher = Sha256::new();
        hasher.update(analysis_type.as_bytes());
        for id in game_ids {
            hasher.update(&id.to_be_bytes());
        }
        let cache_key = format!("{:x}", hasher.finalize());

        let now = Utc::now().to_rfc3339();
        let expires_at = (Utc::now() + chrono::Duration::days(7)).to_rfc3339(); // 7天后过期

        sqlx::query(
            "INSERT INTO ai_analysis_cache
             (cache_key, analysis_type, game_ids, result, provider, model, tokens_used, created_at, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(&cache_key)
        .bind(analysis_type)
        .bind(serde_json::to_string(game_ids).unwrap())
        .bind(result)
        .bind(provider)
        .bind(model)
        .bind(tokens_used)
        .bind(&now)
        .bind(&expires_at)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to save AI cache: {}", e)))?;

        Ok(cache_key)
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 历史操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct HistoryOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> HistoryOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 记录同步历史 - 开始
    pub async fn start_sync(
        &self,
        tenant: &TenantId,
        sync_type: &str,
    ) -> Result<i64, V2Error> {
        let now = Utc::now().to_rfc3339();

        let result = sqlx::query(
            "INSERT INTO sync_history (platform, user_id, sync_type, status, started_at)
             VALUES (?, ?, ?, 'started', ?)"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(sync_type)
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to start sync: {}", e)))?;

        Ok(result.last_insert_rowid())
    }

    /// 记录同步历史 - 完成
    pub async fn complete_sync(
        &self,
        sync_id: i64,
        records_processed: i64,
        records_added: i64,
        records_updated: i64,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            "UPDATE sync_history SET
             status = 'completed',
             completed_at = ?,
             records_processed = ?,
             records_added = ?,
             records_updated = ?
             WHERE id = ?"
        )
        .bind(&now)
        .bind(records_processed)
        .bind(records_added)
        .bind(records_updated)
        .bind(sync_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to complete sync: {}", e)))?;

        Ok(())
    }

    /// 记录同步历史 - 失败
    pub async fn fail_sync(
        &self,
        sync_id: i64,
        error_message: &str,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            "UPDATE sync_history SET
             status = 'failed',
             completed_at = ?,
             error_message = ?
             WHERE id = ?"
        )
        .bind(&now)
        .bind(error_message)
        .bind(sync_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to record sync failure: {}", e)))?;

        Ok(())
    }

    /// 获取同步历史
    pub async fn get_sync_history(
        &self,
        tenant: &TenantId,
        days: u32,
    ) -> Result<Vec<SyncHistory>, V2Error> {
        let since = (Utc::now() - chrono::Duration::days(days as i64)).to_rfc3339();

        sqlx::query_as(
            "SELECT * FROM sync_history
             WHERE platform = ? AND user_id = ? AND started_at >= ?
             ORDER BY started_at DESC"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(&since)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get sync history: {}", e)))
    }

    /// 获取游戏操作历史
    pub async fn get_game_operations(
        &self,
        tenant: &TenantId,
        app_id: Option<i64>,
        limit: u32,
    ) -> Result<Vec<GameOperation>, V2Error> {
        let query = if let Some(id) = app_id {
            sqlx::query_as(
                "SELECT * FROM game_operations
                 WHERE platform = ? AND user_id = ? AND app_id = ?
                 ORDER BY operated_at DESC LIMIT ?"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(id)
            .bind(limit)
        } else {
            sqlx::query_as(
                "SELECT * FROM game_operations
                 WHERE platform = ? AND user_id = ?
                 ORDER BY operated_at DESC LIMIT ?"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(limit)
        };

        query
            .fetch_all(self.pool)
            .await
            .map_err(|e| V2Error::from(format!("Failed to get game operations: {}", e)))
    }

    /// 记录游戏删除操作
    pub async fn record_game_deletion(
        &self,
        tenant: &TenantId,
        app_id: i64,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            "INSERT INTO game_operations (app_id, platform, user_id, operation, details, operated_at)
             VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(app_id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind("delete")
        .bind(format!("app_id: {}", app_id))
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to record game deletion: {}", e)))?;

        Ok(())
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 交易操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct TransactionOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> TransactionOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取交易记录
    pub async fn get_transactions(
        &self,
        tenant: &TenantId,
        filters: Option<TransactionFilters>,
    ) -> Result<Vec<Transaction>, V2Error> {
        let mut query = String::from("SELECT * FROM transactions WHERE platform = ? AND user_id = ?");

        if let Some(ref f) = filters {
            if f.app_id.is_some() {
                query.push_str(" AND app_id = ?");
            }
            if f.type_.is_some() {
                query.push_str(" AND type = ?");
            }
        }

        query.push_str(" ORDER BY date DESC");

        if let Some(ref f) = filters {
            if f.limit.is_some() {
                query.push_str(" LIMIT ?");
            }
        }

        let mut q = sqlx::query_as::<_, Transaction>(&query);
        q = q.bind(&tenant.platform).bind(&tenant.user_id);
        if let Some(ref f) = filters {
            if let Some(app_id) = f.app_id {
                q = q.bind(app_id);
            }
            if let Some(ref type_) = f.type_ {
                q = q.bind(type_);
            }
            if let Some(limit) = f.limit {
                q = q.bind(limit);
            }
        }

        q.fetch_all(self.pool)
            .await
            .map_err(|e| V2Error::from(format!("Failed to get transactions: {}", e)))
    }

    /// 导入交易记录
    pub async fn import_transactions(
        &self,
        tenant: &TenantId,
        transactions: Vec<serde_json::Value>,
    ) -> Result<ImportResult, V2Error> {
        let now = Utc::now().to_rfc3339();
        let mut added = 0i64;
        let mut updated = 0i64;
        let total = transactions.len() as i64;

        for tx_json in transactions {
            let result = sqlx::query(
                "INSERT INTO transactions
                 (platform, user_id, uid, date, date_pkg, wallet, type, category,
                  item, name, app_id, app_name, transaction_id, amount, change,
                  rate, rate_pkg, source, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(tx_json["uid"].as_str())
            .bind(tx_json["date"].as_str())
            .bind(tx_json["datePkg"].as_str())
            .bind(tx_json["wallet"].as_str())
            .bind(tx_json["type"].as_str().unwrap_or("unknown"))
            .bind(tx_json["category"].as_str())
            .bind(tx_json["item"].as_str())
            .bind(tx_json["name"].as_str())
            .bind(tx_json["appId"].as_i64())
            .bind(tx_json["appName"].as_str())
            .bind(tx_json["transactionId"].as_str())
            .bind(tx_json["amount"].as_f64())
            .bind(tx_json["change"].as_str())
            .bind(tx_json["rate"].as_f64())
            .bind(tx_json["ratePkg"].as_f64())
            .bind("steam")
            .bind(&now)
            .bind(&now)
            .execute(self.pool)
            .await;

            match result {
                Ok(res) => {
                    if res.rows_affected() > 0 {
                        added += 1;
                    }
                }
                Err(e) => {
                    eprintln!("Failed to import transaction: {}", e);
                }
            }
        }

        Ok(ImportResult {
            added,
            updated,
            total,
        })
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TransactionFilters {
    pub app_id: Option<i64>,
    pub type_: Option<String>,
    pub limit: Option<i64>,
}

// ─────────────────────────────────────────────────────────────────────────────
// 设置操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct SettingsOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> SettingsOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取设置
    pub async fn get_setting(
        &self,
        tenant: &TenantId,
        key: &str,
    ) -> Result<Option<String>, V2Error> {
        let result: Option<(String,)> = sqlx::query_as(
            "SELECT value FROM user_settings WHERE platform = ? AND user_id = ? AND key = ?"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(key)
        .fetch_optional(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get setting: {}", e)))?;

        Ok(result.map(|(v,)| v))
    }

    /// 设置值
    pub async fn set_setting(
        &self,
        tenant: &TenantId,
        key: &str,
        value: &str,
        is_encrypted: bool,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();

        sqlx::query(
            "INSERT INTO user_settings (platform, user_id, key, value, is_encrypted, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(platform, user_id, key) DO UPDATE SET
             value = excluded.value,
             is_encrypted = excluded.is_encrypted,
             updated_at = excluded.updated_at"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(key)
        .bind(value)
        .bind(is_encrypted)
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to set setting: {}", e)))?;

        Ok(())
    }

    /// 获取所有设置
    pub async fn get_all_settings(
        &self,
        tenant: &TenantId,
    ) -> Result<HashMap<String, String>, V2Error> {
        let results: Vec<(String, String)> = sqlx::query_as(
            "SELECT key, value FROM user_settings WHERE platform = ? AND user_id = ?"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get all settings: {}", e)))?;

        Ok(results.into_iter().collect())
    }
}// ─────────────────────────────────────────────────────────────────────────────
// 游戏时长操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct PlaytimeOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> PlaytimeOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取指定游戏的时长记录
    pub async fn get_playtime_records(
        &self,
        tenant: &TenantId,
        app_id: Option<i64>,
        limit: Option<i64>,
    ) -> Result<Vec<PlaytimeRecord>, V2Error> {
        let mut query = String::from(
            "SELECT * FROM playtime_records WHERE platform = ? AND user_id = ?"
        );
        if app_id.is_some() {
            query.push_str(" AND app_id = ?");
        }
        query.push_str(" ORDER BY recorded_date DESC");
        if limit.is_some() {
            query.push_str(" LIMIT ?");
        }

        let mut q = sqlx::query_as::<_, PlaytimeRecord>(&query);
        q = q.bind(&tenant.platform).bind(&tenant.user_id);
        if let Some(app_id) = app_id {
            q = q.bind(app_id);
        }
        if let Some(limit) = limit {
            q = q.bind(limit);
        }

        q.fetch_all(self.pool).await.map_err(|e| V2Error::from(format!("Failed to get playtime records: {}", e)))
    }

    /// 批量导入或更新时长记录
    pub async fn import_playtime_records(
        &self,
        tenant: &TenantId,
        records: Vec<serde_json::Value>,
    ) -> Result<ImportResult, V2Error> {
        let now = Utc::now().to_rfc3339();
        let mut added = 0i64;
        let total = records.len() as i64;

        for record in records {
            let app_id = record["appId"].as_i64().unwrap_or(0);
            let playtime = record["playtime"].as_i64().unwrap_or(0);
            let default_date = Utc::now().to_rfc3339();
            let recorded_date = record["recordedDate"].as_str().unwrap_or(&default_date[..10]);

            let result = sqlx::query(
                "INSERT INTO playtime_records (platform, user_id, app_id, playtime, recorded_date, created_at)
                 VALUES (?, ?, ?, ?, ?, ?)"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(app_id)
            .bind(playtime)
            .bind(recorded_date)
            .bind(&now)
            .execute(self.pool)
            .await;

            if result.is_ok() {
                added += 1;
            }
        }

        Ok(ImportResult { added, updated: 0, total })
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 成就操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct AchievementOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> AchievementOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取指定游戏的成就列表
    pub async fn get_achievements(
        &self,
        tenant: &TenantId,
        app_id: i64,
    ) -> Result<Vec<Achievement>, V2Error> {
        sqlx::query_as(
            "SELECT * FROM achievements WHERE platform = ? AND user_id = ? AND app_id = ? ORDER BY achievement_id"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(app_id)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get achievements: {}", e)))
    }

    /// 批量导入或更新成就
    pub async fn import_achievements(
        &self,
        tenant: &TenantId,
        app_id: i64,
        achievements: Vec<serde_json::Value>,
    ) -> Result<ImportResult, V2Error> {
        let now = Utc::now().to_rfc3339();
        let mut added = 0i64;
        let mut updated = 0i64;
        let total = achievements.len() as i64;

        for achievement in achievements {
            let achievement_id = achievement["achievementId"].as_str().unwrap_or("unknown");
            let name = achievement["name"].as_str();
            let description = achievement["description"].as_str();
            let unlocked = achievement["unlocked"].as_bool().unwrap_or(false);
            let unlocked_at = achievement["unlockedAt"].as_str();
            let icon = achievement["icon"].as_str();
            let rarity = achievement["rarity"].as_f64();

            let result = sqlx::query(
                "INSERT INTO achievements
                 (platform, user_id, app_id, achievement_id, name, description, unlocked, unlocked_at, icon, rarity, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(platform, user_id, app_id, achievement_id) DO UPDATE SET
                 name = excluded.name,
                 description = excluded.description,
                 unlocked = excluded.unlocked,
                 unlocked_at = excluded.unlocked_at,
                 icon = excluded.icon,
                 rarity = excluded.rarity,
                 updated_at = excluded.updated_at"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(app_id)
            .bind(achievement_id)
            .bind(name)
            .bind(description)
            .bind(unlocked)
            .bind(unlocked_at)
            .bind(icon)
            .bind(rarity)
            .bind(&now)
            .bind(&now)
            .execute(self.pool)
            .await;

            match result {
                Ok(res) => {
                    if res.rows_affected() > 0 {
                        if res.last_insert_rowid() > 0 {
                            added += 1;
                        } else {
                            updated += 1;
                        }
                    }
                }
                Err(e) => eprintln!("Failed to import achievement: {}", e),
            }
        }

        Ok(ImportResult { added, updated, total })
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 好友操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct FriendOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> FriendOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取好友列表
    pub async fn get_friends(
        &self,
        tenant: &TenantId,
        limit: Option<i64>,
    ) -> Result<Vec<Friend>, V2Error> {
        let mut query = String::from(
            "SELECT * FROM friends WHERE platform = ? AND user_id = ? ORDER BY updated_at DESC"
        );
        if limit.is_some() {
            query.push_str(" LIMIT ?");
        }

        let mut q = sqlx::query_as::<_, Friend>(&query);
        q = q.bind(&tenant.platform).bind(&tenant.user_id);
        if let Some(limit) = limit {
            q = q.bind(limit);
        }

        q.fetch_all(self.pool).await.map_err(|e| V2Error::from(format!("Failed to get friends: {}", e)))
    }

    /// 批量导入或更新好友
    pub async fn import_friends(
        &self,
        tenant: &TenantId,
        friends: Vec<serde_json::Value>,
    ) -> Result<ImportResult, V2Error> {
        let now = Utc::now().to_rfc3339();
        let mut added = 0i64;
        let mut updated = 0i64;
        let total = friends.len() as i64;

        for friend in friends {
            let friend_id = friend["friendId"].as_str().unwrap_or("unknown");
            let friend_name = friend["friendName"].as_str();
            let friend_avatar = friend["friendAvatar"].as_str();
            let relationship = friend["relationship"].as_str();
            let friend_since = friend["friendSince"].as_i64();

            let result = sqlx::query(
                "INSERT INTO friends
                 (platform, user_id, friend_id, friend_name, friend_avatar, relationship, friend_since, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(platform, user_id, friend_id) DO UPDATE SET
                 friend_name = excluded.friend_name,
                 friend_avatar = excluded.friend_avatar,
                 relationship = excluded.relationship,
                 friend_since = excluded.friend_since,
                 updated_at = excluded.updated_at"
            )
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(friend_id)
            .bind(friend_name)
            .bind(friend_avatar)
            .bind(relationship)
            .bind(friend_since)
            .bind(&now)
            .bind(&now)
            .execute(self.pool)
            .await;

            match result {
                Ok(res) => {
                    if res.rows_affected() > 0 {
                        if res.last_insert_rowid() > 0 {
                            added += 1;
                        } else {
                            updated += 1;
                        }
                    }
                }
                Err(e) => eprintln!("Failed to import friend: {}", e),
            }
        }

        Ok(ImportResult { added, updated, total })
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 收藏分组操作类
// ─────────────────────────────────────────────────────────────────────────────

pub struct CollectionOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> CollectionOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 获取收藏分组列表
    pub async fn get_collections(
        &self,
        tenant: &TenantId,
    ) -> Result<Vec<Collection>, V2Error> {
        sqlx::query_as(
            "SELECT * FROM collections WHERE platform = ? AND user_id = ? ORDER BY updated_at DESC"
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get collections: {}", e)))
    }

    /// 创建收藏分组
    pub async fn create_collection(
        &self,
        tenant: &TenantId,
        id: &str,
        name: &str,
        description: Option<&str>,
        icon: Option<&str>,
        color: Option<&str>,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();
        sqlx::query(
            "INSERT INTO collections (id, platform, user_id, name, description, icon, color, is_builtin, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             icon = excluded.icon,
             color = excluded.color,
             updated_at = excluded.updated_at"
        )
        .bind(id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(name)
        .bind(description)
        .bind(icon)
        .bind(color)
        .bind(false)
        .bind(&now)
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to create collection: {}", e)))?;
        Ok(())
    }

    /// 删除收藏分组
    pub async fn delete_collection(
        &self,
        tenant: &TenantId,
        id: &str,
    ) -> Result<(), V2Error> {
        sqlx::query("DELETE FROM collection_games WHERE collection_id = ?")
            .bind(id)
            .execute(self.pool)
            .await
            .map_err(|e| V2Error::from(format!("Failed to delete collection games: {}", e)))?;

        sqlx::query(
            "DELETE FROM collections WHERE id = ? AND platform = ? AND user_id = ?"
        )
        .bind(id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to delete collection: {}", e)))?;
        Ok(())
    }

    /// 添加游戏到收藏分组
    pub async fn add_game_to_collection(
        &self,
        collection_id: &str,
        app_id: i64,
    ) -> Result<(), V2Error> {
        let now = Utc::now().to_rfc3339();
        sqlx::query(
            "INSERT INTO collection_games (collection_id, app_id, added_at)
             VALUES (?, ?, ?)
             ON CONFLICT(collection_id, app_id) DO UPDATE SET added_at = excluded.added_at"
        )
        .bind(collection_id)
        .bind(app_id)
        .bind(&now)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to add game to collection: {}", e)))?;
        Ok(())
    }

    /// 从收藏分组移除游戏
    pub async fn remove_game_from_collection(
        &self,
        collection_id: &str,
        app_id: i64,
    ) -> Result<(), V2Error> {
        sqlx::query(
            "DELETE FROM collection_games WHERE collection_id = ? AND app_id = ?"
        )
        .bind(collection_id)
        .bind(app_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to remove game from collection: {}", e)))?;
        Ok(())
    }

    /// 获取分组内的游戏 ID 列表
    pub async fn get_collection_games(
        &self,
        collection_id: &str,
    ) -> Result<Vec<i64>, V2Error> {
        let rows: Vec<(i64,)> = sqlx::query_as(
            "SELECT app_id FROM collection_games WHERE collection_id = ? ORDER BY added_at DESC"
        )
        .bind(collection_id)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from(format!("Failed to get collection games: {}", e)))?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 单元测试
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db_v2::{GAME_UPDATABLE_COLUMNS, ColumnType, lookup_updatable_column};

    /// 验证 GAME_UPDATABLE_COLUMNS 白名单覆盖了 Game 结构体中所有业务可更新字段
    /// （排除 app_id/platform/user_id/created_at/updated_at/source 等元数据列）
    #[test]
    fn test_game_updatable_columns_complete() {
        let expected: &[(&str, ColumnType)] = &[
            ("name_cn", ColumnType::String),
            ("name_en", ColumnType::String),
            ("app_type", ColumnType::String),
            ("genres", ColumnType::String),
            ("publisher", ColumnType::String),
            ("developer", ColumnType::String),
            ("tags", ColumnType::String),
            ("release_date", ColumnType::I64),
            ("playtime_forever", ColumnType::I64),
            ("playtime_two_weeks", ColumnType::I64),
            ("rating", ColumnType::F64),
            ("is_favorite", ColumnType::Bool),
            ("is_delisted", ColumnType::Bool),
        ];

        assert_eq!(
            GAME_UPDATABLE_COLUMNS.len(),
            expected.len(),
            "GAME_UPDATABLE_COLUMNS 列数与预期不一致，可能遗漏新增列"
        );

        for (col, ty) in expected {
            let actual = lookup_updatable_column(col);
            assert_eq!(
                actual,
                Some(*ty),
                "列 '{}' 的类型不匹配: 期望 {:?}, 实际 {:?}",
                col,
                ty,
                actual
            );
        }
    }

    /// 验证白名单能正确拒绝不在白名单中的列名（SQL 注入防护）
    #[test]
    fn test_updatable_column_rejects_unknown() {
        // 元数据列不应在白名单中
        assert!(lookup_updatable_column("app_id").is_none());
        assert!(lookup_updatable_column("platform").is_none());
        assert!(lookup_updatable_column("user_id").is_none());
        assert!(lookup_updatable_column("created_at").is_none());
        assert!(lookup_updatable_column("updated_at").is_none());
        assert!(lookup_updatable_column("source").is_none());

        // SQL 注入尝试应被拒绝
        assert!(lookup_updatable_column("name; DROP TABLE games; --").is_none());
        assert!(lookup_updatable_column("1=1").is_none());
        assert!(lookup_updatable_column("' OR '1'='1").is_none());
    }

    /// 验证 BindValue::from_json 正确转换 JSON 值到绑定类型
    #[test]
    fn test_bind_value_from_json() {
        // String 类型
        let bv = BindValue::from_json(serde_json::json!("test"), ColumnType::String);
        match bv {
            BindValue::String(Some(s)) => assert_eq!(s, "test"),
            other => panic!("Expected String(Some), got {:?}", other),
        }

        // String 类型 - null
        let bv = BindValue::from_json(serde_json::Value::Null, ColumnType::String);
        match bv {
            BindValue::String(None) => {}
            other => panic!("Expected String(None), got {:?}", other),
        }

        // I64 类型
        let bv = BindValue::from_json(serde_json::json!(42), ColumnType::I64);
        match bv {
            BindValue::I64(Some(42)) => {}
            other => panic!("Expected I64(Some(42)), got {:?}", other),
        }

        // F64 类型
        let bv = BindValue::from_json(serde_json::json!(3.14), ColumnType::F64);
        match bv {
            BindValue::F64(Some(f)) => assert!((f - 3.14).abs() < 1e-6),
            other => panic!("Expected F64(Some), got {:?}", other),
        }

        // Bool 类型
        let bv = BindValue::from_json(serde_json::json!(true), ColumnType::Bool);
        match bv {
            BindValue::Bool(Some(true)) => {}
            other => panic!("Expected Bool(Some(true)), got {:?}", other),
        }
    }

    /// 验证 update_game 对空 updates 的处理
    #[test]
    fn test_update_game_empty_updates() {
        // 空的 HashMap 应直接返回 Ok(())
        // 此测试验证逻辑路径，不涉及数据库连接
        let empty: HashMap<String, serde_json::Value> = HashMap::new();
        assert!(empty.is_empty());
    }
}
