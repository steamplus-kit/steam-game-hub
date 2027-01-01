// 数据迁移工具 - Dexie IndexedDB 到 SQLite 迁移
// 用于将前端 Dexie 数据库的数据迁移到后端 SQLite

use crate::db_v2::{Database, TenantId, V2Error};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;

/// 迁移结果
#[derive(Debug, Serialize, Deserialize)]
pub struct MigrationResult {
    pub success: bool,
    pub games_migrated: i64,
    pub transactions_migrated: i64,
    pub playtime_records_migrated: i64,
    pub achievements_migrated: i64,
    pub friends_migrated: i64,
    pub errors: Vec<String>,
    pub migrated_at: String,
}

/// IndexedDB 导出数据结构
#[derive(Debug, Serialize, Deserialize)]
pub struct IndexedDBExport {
    pub games: Option<Vec<serde_json::Value>>,
    pub transactions: Option<Vec<serde_json::Value>>,
    pub playtime: Option<Vec<serde_json::Value>>,
    pub achievements: Option<Vec<serde_json::Value>>,
    pub friends: Option<Vec<serde_json::Value>>,
}

/// 从 IndexedDB JSON 文件迁移数据到 SQLite
///
/// `allowed_dirs` 为允许读取的目录白名单（应用数据目录 + 用户下载/文档/桌面），
/// 防止前端传入任意路径进行文件读取探测。
pub async fn migrate_from_indexeddb(
    db: &Database,
    export_file: &str,
    platform: &str,
    user_id: &str,
    allowed_dirs: &[std::path::PathBuf],
) -> Result<MigrationResult, V2Error> {
    let mut result = MigrationResult {
        success: true,
        games_migrated: 0,
        transactions_migrated: 0,
        playtime_records_migrated: 0,
        achievements_migrated: 0,
        friends_migrated: 0,
        errors: Vec::new(),
        migrated_at: Utc::now().to_rfc3339(),
    };

    // 读取导出文件（先做路径白名单校验）
    let canonical_file = std::path::Path::new(export_file)
        .canonicalize()
        .map_err(|e| V2Error::from(format!("Failed to resolve export file: {}", e)))?;

    let mut allowed = false;
    for dir in allowed_dirs {
        if let Ok(canonical_dir) = dir.canonicalize() {
            if canonical_file.starts_with(&canonical_dir) {
                allowed = true;
                break;
            }
        }
    }
    if !allowed {
        return Err(V2Error::from(
            "导出文件必须位于应用数据目录、下载、文档或桌面目录内".to_string(),
        ));
    }

    let json_content = fs::read_to_string(&canonical_file)
        .map_err(|e| V2Error::from(format!("Failed to read export file: {}", e)))?;

    let export: IndexedDBExport = serde_json::from_str(&json_content)
        .map_err(|e| V2Error::from(format!("Failed to parse export JSON: {}", e)))?;

    let tenant = TenantId::new(platform, user_id);

    // 迁移游戏数据
    if let Some(games) = export.games {
        match migrate_games(db, &tenant, games).await {
            Ok(count) => result.games_migrated = count,
            Err(e) => {
                result.errors.push(format!("Games migration failed: {}", e));
                result.success = false;
            }
        }
    }

    // 迁移交易记录
    if let Some(transactions) = export.transactions {
        match migrate_transactions(db, &tenant, transactions).await {
            Ok(count) => result.transactions_migrated = count,
            Err(e) => {
                result.errors.push(format!("Transactions migration failed: {}", e));
                result.success = false;
            }
        }
    }

    // 迁移时长记录
    if let Some(playtime) = export.playtime {
        match migrate_playtime(db, &tenant, playtime).await {
            Ok(count) => result.playtime_records_migrated = count,
            Err(e) => {
                result.errors.push(format!("Playtime migration failed: {}", e));
                result.success = false;
            }
        }
    }

    // 迁移成就记录
    if let Some(achievements) = export.achievements {
        match migrate_achievements(db, &tenant, achievements).await {
            Ok(count) => result.achievements_migrated = count,
            Err(e) => {
                result.errors.push(format!("Achievements migration failed: {}", e));
                result.success = false;
            }
        }
    }

    // 迁移好友记录
    if let Some(friends) = export.friends {
        match migrate_friends(db, &tenant, friends).await {
            Ok(count) => result.friends_migrated = count,
            Err(e) => {
                result.errors.push(format!("Friends migration failed: {}", e));
                result.success = false;
            }
        }
    }

    Ok(result)
}

/// 迁移游戏数据
async fn migrate_games(
    db: &Database,
    tenant: &TenantId,
    games: Vec<serde_json::Value>,
) -> Result<i64, V2Error> {
    let ops = db.games();
    let result = ops.import_games(tenant, games, "indexeddb_migration").await?;
    Ok(result.added + result.updated)
}

/// 迁移交易记录
async fn migrate_transactions(
    db: &Database,
    tenant: &TenantId,
    transactions: Vec<serde_json::Value>,
) -> Result<i64, V2Error> {
    let ops = db.transactions();
    let result = ops.import_transactions(tenant, transactions).await?;
    Ok(result.added)
}

/// 迁移时长记录
async fn migrate_playtime(
    db: &Database,
    tenant: &TenantId,
    playtime_records: Vec<serde_json::Value>,
) -> Result<i64, V2Error> {
    let mut migrated = 0i64;

    for record in playtime_records {
        let app_id = record["appId"].as_i64().unwrap_or(0);
        let playtime = record["playtime"].as_i64().unwrap_or(0);
        let default_date = Utc::now().to_rfc3339();
        let recorded_date = record["recordedDate"].as_str().unwrap_or(&default_date[..10]);
        let now = Utc::now().to_rfc3339();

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
        .execute(db.pool())
        .await;

        if result.is_ok() {
            migrated += 1;
        }
    }

    Ok(migrated)
}

/// 迁移成就记录
async fn migrate_achievements(
    db: &Database,
    tenant: &TenantId,
    achievements: Vec<serde_json::Value>,
) -> Result<i64, V2Error> {
    let mut migrated = 0i64;
    let now = Utc::now().to_rfc3339();

    for achievement in achievements {
        let app_id = achievement["appId"].as_i64().unwrap_or(0);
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
             unlocked = excluded.unlocked,
             unlocked_at = excluded.unlocked_at,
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
        .execute(db.pool())
        .await;

        if result.is_ok() {
            migrated += 1;
        }
    }

    Ok(migrated)
}

/// 迁移好友记录
async fn migrate_friends(
    db: &Database,
    tenant: &TenantId,
    friends: Vec<serde_json::Value>,
) -> Result<i64, V2Error> {
    let mut migrated = 0i64;
    let now = Utc::now().to_rfc3339();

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
        .execute(db.pool())
        .await;

        if result.is_ok() {
            migrated += 1;
        }
    }

    Ok(migrated)
}

/// 验证迁移结果
pub async fn verify_migration(
    db: &Database,
    platform: &str,
    user_id: &str,
) -> Result<MigrationVerification, V2Error> {
    let tenant = TenantId::new(platform, user_id);

    // 统计各表记录数
    let games_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM games WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| V2Error::from(format!("Failed to count games: {}", e)))?;

    let transactions_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM transactions WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| V2Error::from(format!("Failed to count transactions: {}", e)))?;

    let playtime_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM playtime_records WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| V2Error::from(format!("Failed to count playtime: {}", e)))?;

    let achievements_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM achievements WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| V2Error::from(format!("Failed to count achievements: {}", e)))?;

    let friends_count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM friends WHERE platform = ? AND user_id = ?"
    )
    .bind(&tenant.platform)
    .bind(&tenant.user_id)
    .fetch_one(db.pool())
    .await
    .map_err(|e| V2Error::from(format!("Failed to count friends: {}", e)))?;

    Ok(MigrationVerification {
        games_count: games_count.0,
        transactions_count: transactions_count.0,
        playtime_count: playtime_count.0,
        achievements_count: achievements_count.0,
        friends_count: friends_count.0,
        verified_at: Utc::now().to_rfc3339(),
    })
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MigrationVerification {
    pub games_count: i64,
    pub transactions_count: i64,
    pub playtime_count: i64,
    pub achievements_count: i64,
    pub friends_count: i64,
    pub verified_at: String,
}