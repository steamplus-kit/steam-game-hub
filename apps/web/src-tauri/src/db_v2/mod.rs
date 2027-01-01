// 数据访问层 V2 - 统一的数据库管理 (sqlx)
// 参考 skills-manage 的 Database 设计

mod schema;
mod operations;
mod notification_ops;
pub mod migration;
pub mod error;

pub use schema::*;
pub use operations::*;
pub use notification_ops::{NotificationOperations, NotificationRecord, InsertNotification};
#[allow(unused_imports)]
pub use error::{V2Error, codes};

use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions},
    SqlitePool,
};
use std::str::FromStr;

pub type DbPool = SqlitePool;

/// 统一的数据库管理类
pub struct Database {
    pool: DbPool,
}

impl Database {
    /// 创建数据库连接池 (WAL 模式)
    pub async fn new(db_path: &str) -> Result<Self, String> {
        let opts = SqliteConnectOptions::from_str(&format!("sqlite:{}", db_path))
            .map_err(|e| format!("Failed to parse database path: {}", e))?
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal);

        let pool = SqlitePoolOptions::new()
            .max_connections(5)
            .connect_with(opts)
            .await
            .map_err(|e| format!("Failed to connect to database: {}", e))?;

        Ok(Self { pool })
    }

    /// 初始化数据库 Schema
    pub async fn init_schema(&self) -> Result<(), String> {
        // 启用 WAL 模式
        sqlx::query("PRAGMA journal_mode=WAL")
            .execute(&self.pool)
            .await
            .map_err(|e| format!("Failed to enable WAL mode: {}", e))?;

        // 执行 Schema V2
        sqlx::query(SCHEMA_V2)
            .execute(&self.pool)
            .await
            .map_err(|e| format!("Failed to initialize schema: {}", e))?;

        Ok(())
    }

    /// 获取连接池引用
    pub fn pool(&self) -> &DbPool {
        &self.pool
    }

    /// 获取游戏操作类
    pub fn games(&self) -> GameOperations<'_> {
        GameOperations::new(&self.pool)
    }

    /// 获取缓存操作类
    pub fn cache(&self) -> CacheOperations<'_> {
        CacheOperations::new(&self.pool)
    }

    /// 获取历史操作类
    pub fn history(&self) -> HistoryOperations<'_> {
        HistoryOperations::new(&self.pool)
    }

    /// 获取交易操作类
    pub fn transactions(&self) -> TransactionOperations<'_> {
        TransactionOperations::new(&self.pool)
    }

    /// 获取设置操作类
    pub fn settings(&self) -> SettingsOperations<'_> {
        SettingsOperations::new(&self.pool)
    }

    /// 获取时长操作类
    pub fn playtime(&self) -> PlaytimeOperations<'_> {
        PlaytimeOperations::new(&self.pool)
    }

    /// 获取成就操作类
    pub fn achievements(&self) -> AchievementOperations<'_> {
        AchievementOperations::new(&self.pool)
    }

    /// 获取好友操作类
    pub fn friends(&self) -> FriendOperations<'_> {
        FriendOperations::new(&self.pool)
    }

    /// 获取收藏分组操作类
    pub fn collections(&self) -> CollectionOperations<'_> {
        CollectionOperations::new(&self.pool)
    }

    /// 获取通知历史操作类
    pub fn notifications(&self) -> NotificationOperations<'_> {
        NotificationOperations::new(&self.pool)
    }
}

/// 初始化 v2 数据库（使用与旧库相同的数据库文件，不同连接池）
pub async fn init_v2_db(db_path: &str) -> Result<Database, String> {
    let db = Database::new(db_path).await?;
    db.init_schema().await?;
    Ok(db)
}

/// 全局 v2 数据库实例。
///
/// 使用 `OnceLock<Database>` 而非 `Mutex<Database>`，因为 `SqlitePool` 内部已是
/// 线程安全的（`Arc` 封装），无需额外加锁。命令通过 `get_db_v2()` 获取 `&'static Database`，
/// 若初始化失败则返回 `V2Error::db_not_ready()`，避免 panic。
static DB_V2_INSTANCE: std::sync::OnceLock<Database> = std::sync::OnceLock::new();

/// 初始化全局 v2 数据库实例。
///
/// 成功后通过 `get_db_v2()` 获取；失败时 `DB_V2_INSTANCE` 保持 `None`，
/// 命令调用 `get_db_v2()` 将返回 `V2Error::db_not_ready()` 而非 panic。
pub async fn init_global_db_v2(db_path: &str) -> Result<(), String> {
    let db = init_v2_db(db_path).await?;
    DB_V2_INSTANCE
        .set(db)
        .map_err(|_| "DB_V2 already initialized".to_string())
}

/// 获取全局 v2 数据库实例。
///
/// 若初始化失败或未调用 `init_global_db_v2`，返回 `V2Error::db_not_ready()`，
/// 命令可通过 `?` 传播该错误，前端收到结构化错误码 `DB_NOT_READY`。
pub fn get_db_v2() -> Result<&'static Database, V2Error> {
    DB_V2_INSTANCE.get().ok_or(V2Error::db_not_ready())
}
