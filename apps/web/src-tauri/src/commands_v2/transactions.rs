// 交易管理命令
// 参考 skills-manage 的模块化设计

use crate::db_v2::{ImportResult, Transaction, TransactionFilters, TenantId, V2Error};

/// 获取交易记录
#[tauri::command]
pub async fn get_transactions(
    platform: String,
    user_id: String,
    filters: Option<TransactionFilters>,
) -> Result<Vec<Transaction>, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.transactions();
    ops.get_transactions(&tenant, filters).await
}

/// 导入交易记录
#[tauri::command]
pub async fn import_transactions(
    platform: String,
    user_id: String,
    transactions: Vec<serde_json::Value>,
) -> Result<ImportResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);
    let ops = db.transactions();
    ops.import_transactions(&tenant, transactions).await
}

/// 获取交易统计
#[tauri::command]
pub async fn get_transaction_stats(
    platform: String,
    user_id: String,
    year: Option<i32>,
) -> Result<TransactionStats, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let tenant = TenantId::new(&platform, &user_id);

    let mut query = String::from(
        "SELECT
            COUNT(*) as total_count,
            SUM(CASE WHEN type = 'purchase' THEN 1 ELSE 0 END) as purchase_count,
            SUM(CASE WHEN type = 'refund' THEN 1 ELSE 0 END) as refund_count,
            SUM(CASE WHEN type = 'purchase' THEN amount ELSE 0 END) as total_spent,
            SUM(CASE WHEN type = 'refund' THEN ABS(amount) ELSE 0 END) as total_refunded
         FROM transactions WHERE platform = ? AND user_id = ?"
    );

    if year.is_some() {
        query.push_str(" AND strftime('%Y', date) = ?");
    }

    let mut q = sqlx::query_as::<_, TransactionStatsResult>(&query)
        .bind(&tenant.platform)
        .bind(&tenant.user_id);
    if let Some(y) = year {
        q = q.bind(y.to_string());
    }

    let result: TransactionStatsResult = q
        .fetch_one(db.pool())
        .await
        .map_err(|e| V2Error::from_sqlx(e, "Failed to get transaction stats"))?;

    Ok(TransactionStats {
        total_count: result.total_count,
        purchase_count: result.purchase_count,
        refund_count: result.refund_count,
        total_spent: result.total_spent.unwrap_or(0.0),
        total_refunded: result.total_refunded.unwrap_or(0.0)})
}

#[derive(Debug, sqlx::FromRow)]
struct TransactionStatsResult {
    total_count: i64,
    purchase_count: i64,
    refund_count: i64,
    total_spent: Option<f64>,
    total_refunded: Option<f64>}

#[derive(Debug, serde::Serialize)]
pub struct TransactionStats {
    pub total_count: i64,
    pub purchase_count: i64,
    pub refund_count: i64,
    pub total_spent: f64,
    pub total_refunded: f64}