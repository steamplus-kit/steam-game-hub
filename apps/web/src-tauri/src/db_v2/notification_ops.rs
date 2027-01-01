// 通知历史操作层
//
// 提供 notification_history 表的 CRUD 与批量操作。
// 遵循 operations.rs 的 Operations 模式：持有 &SqlitePool 引用，
// 通过 TenantId 进行多租户隔离。
//
// 通知项的 metadata 字段在 SQLite 中以 JSON 字符串存储，
// 在 Rust 侧用 serde_json::Value 承载，由前端负责结构化解析。

use crate::db_v2::operations::TenantId;
use crate::db_v2::V2Error;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

/// 通知历史记录（与前端 NotificationItem 对应）
///
/// `read` 字段在 SQLite 中存为 INTEGER（0/1），Rust 侧用 bool，
/// 通过 sqlx 的 Type derive 自动转换。
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct NotificationRecord {
    pub id: String,
    #[serde(skip_serializing)]
    pub platform: String,
    #[serde(skip_serializing, rename = "user_id")]
    pub user_id: String,
    #[serde(rename = "type")]
    pub notification_type: String,
    pub title: String,
    pub body: String,
    pub icon: Option<String>,
    pub action_url: Option<String>,
    pub action_label: Option<String>,
    pub priority: String,
    pub scope_key: Option<String>,
    pub created_at: String,
    pub read: bool,
    /// JSON 字符串，前端解析为 NotificationMetadata
    pub metadata: Option<String>,
}

/// 插入通知时用的参数（不含 id/created_at/read，由数据库或服务端补充）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InsertNotification {
    pub id: String,
    pub notification_type: String,
    pub title: String,
    pub body: String,
    pub icon: Option<String>,
    pub action_url: Option<String>,
    pub action_label: Option<String>,
    pub priority: String,
    pub scope_key: Option<String>,
    pub created_at: String,
    pub metadata: Option<String>,
}

/// 通知历史操作类
pub struct NotificationOperations<'a> {
    pool: &'a SqlitePool,
}

impl<'a> NotificationOperations<'a> {
    pub fn new(pool: &'a SqlitePool) -> Self {
        Self { pool }
    }

    /// 插入一条通知历史
    pub async fn insert(
        &self,
        tenant: &TenantId,
        notif: &InsertNotification,
    ) -> Result<(), V2Error> {
        sqlx::query(
            r#"INSERT INTO notification_history
               (id, platform, user_id, type, title, body, icon, action_url, action_label,
                priority, scope_key, created_at, read, metadata)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"#,
        )
        .bind(&notif.id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(&notif.notification_type)
        .bind(&notif.title)
        .bind(&notif.body)
        .bind(&notif.icon)
        .bind(&notif.action_url)
        .bind(&notif.action_label)
        .bind(&notif.priority)
        .bind(&notif.scope_key)
        .bind(&notif.created_at)
        .bind(&notif.metadata)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "insert notification"))?;
        Ok(())
    }

    /// 批量插入通知历史（事务保证原子性）
    pub async fn insert_batch(
        &self,
        tenant: &TenantId,
        notifs: &[InsertNotification],
    ) -> Result<(), V2Error> {
        if notifs.is_empty() {
            return Ok(());
        }

        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| V2Error::from_sqlx(e, "begin tx for notification batch"))?;

        for notif in notifs {
            sqlx::query(
                r#"INSERT INTO notification_history
                   (id, platform, user_id, type, title, body, icon, action_url, action_label,
                    priority, scope_key, created_at, read, metadata)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)"#,
            )
            .bind(&notif.id)
            .bind(&tenant.platform)
            .bind(&tenant.user_id)
            .bind(&notif.notification_type)
            .bind(&notif.title)
            .bind(&notif.body)
            .bind(&notif.icon)
            .bind(&notif.action_url)
            .bind(&notif.action_label)
            .bind(&notif.priority)
            .bind(&notif.scope_key)
            .bind(&notif.created_at)
            .bind(&notif.metadata)
            .execute(&mut *tx)
            .await
            .map_err(|e| V2Error::from_sqlx(e, "insert notification in batch"))?;
        }

        tx.commit()
            .await
            .map_err(|e| V2Error::from_sqlx(e, "commit notification batch"))?;
        Ok(())
    }

    /// 查询通知历史（按创建时间倒序，支持 limit）
    pub async fn list(
        &self,
        tenant: &TenantId,
        limit: Option<i64>,
    ) -> Result<Vec<NotificationRecord>, V2Error> {
        let sql = if limit.is_some() {
            r#"SELECT id, platform, user_id, type, title, body, icon, action_url,
                      action_label, priority, scope_key, created_at, read, metadata
               FROM notification_history
               WHERE platform = ? AND user_id = ?
               ORDER BY created_at DESC
               LIMIT ?"#
        } else {
            r#"SELECT id, platform, user_id, type, title, body, icon, action_url,
                      action_label, priority, scope_key, created_at, read, metadata
               FROM notification_history
               WHERE platform = ? AND user_id = ?
               ORDER BY created_at DESC"#
        };

        let mut q = sqlx::query_as::<_, NotificationRecord>(sql)
            .bind(&tenant.platform)
            .bind(&tenant.user_id);

        if let Some(l) = limit {
            q = q.bind(l);
        }

        q.fetch_all(self.pool)
            .await
            .map_err(|e| V2Error::from_sqlx(e, "list notifications"))
    }

    /// 查询未读通知（按创建时间倒序）
    pub async fn list_unread(
        &self,
        tenant: &TenantId,
    ) -> Result<Vec<NotificationRecord>, V2Error> {
        sqlx::query_as::<_, NotificationRecord>(
            r#"SELECT id, platform, user_id, type, title, body, icon, action_url,
                      action_label, priority, scope_key, created_at, read, metadata
               FROM notification_history
               WHERE platform = ? AND user_id = ? AND read = 0
               ORDER BY created_at DESC"#,
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .fetch_all(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "list unread notifications"))
    }

    /// 统计未读数量
    pub async fn unread_count(&self, tenant: &TenantId) -> Result<i64, V2Error> {
        let row: (i64,) = sqlx::query_as(
            r#"SELECT COUNT(*) FROM notification_history
               WHERE platform = ? AND user_id = ? AND read = 0"#,
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .fetch_one(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "count unread notifications"))?;
        Ok(row.0)
    }

    /// 标记单条为已读
    pub async fn mark_read(&self, tenant: &TenantId, id: &str) -> Result<(), V2Error> {
        sqlx::query(
            r#"UPDATE notification_history SET read = 1
               WHERE id = ? AND platform = ? AND user_id = ?"#,
        )
        .bind(id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "mark notification read"))?;
        Ok(())
    }

    /// 标记全部为已读
    pub async fn mark_all_read(&self, tenant: &TenantId) -> Result<u64, V2Error> {
        let result = sqlx::query(
            r#"UPDATE notification_history SET read = 1
               WHERE platform = ? AND user_id = ? AND read = 0"#,
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "mark all notifications read"))?;
        Ok(result.rows_affected())
    }

    /// 删除单条通知
    pub async fn delete(&self, tenant: &TenantId, id: &str) -> Result<(), V2Error> {
        sqlx::query(
            r#"DELETE FROM notification_history
               WHERE id = ? AND platform = ? AND user_id = ?"#,
        )
        .bind(id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "delete notification"))?;
        Ok(())
    }

    /// 清空当前租户的全部通知历史
    pub async fn clear_all(&self, tenant: &TenantId) -> Result<u64, V2Error> {
        let result = sqlx::query(
            r#"DELETE FROM notification_history
               WHERE platform = ? AND user_id = ?"#,
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "clear all notifications"))?;
        Ok(result.rows_affected())
    }

    /// 清理超出上限的旧通知（保留最近 N 条）
    pub async fn trim_to_limit(
        &self,
        tenant: &TenantId,
        limit: i64,
    ) -> Result<u64, V2Error> {
        // 删除超出 limit 的最旧记录
        let result = sqlx::query(
            r#"DELETE FROM notification_history
               WHERE platform = ? AND user_id = ?
               AND id NOT IN (
                   SELECT id FROM notification_history
                   WHERE platform = ? AND user_id = ?
                   ORDER BY created_at DESC
                   LIMIT ?
               )"#,
        )
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(&tenant.platform)
        .bind(&tenant.user_id)
        .bind(limit)
        .execute(self.pool)
        .await
        .map_err(|e| V2Error::from_sqlx(e, "trim notifications"))?;
        Ok(result.rows_affected())
    }
}
