// 数据迁移命令
// 提供前端调用的迁移接口

use std::path::PathBuf;

use tauri::Manager;

use crate::db_v2::{V2Error, migration::{migrate_from_indexeddb, verify_migration, MigrationResult, MigrationVerification}};

/// 构造允许读取迁移文件的目录白名单
fn migration_allowed_dirs(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(dir) = app.path().app_data_dir() {
        dirs.push(dir);
    }
    if let Ok(dir) = app.path().download_dir() {
        dirs.push(dir);
    }
    if let Ok(dir) = app.path().document_dir() {
        dirs.push(dir);
    }
    if let Ok(dir) = app.path().desktop_dir() {
        dirs.push(dir);
    }
    dirs
}

/// 从 IndexedDB 迁移数据
#[tauri::command]
pub async fn migrate_from_indexeddb_command(
    app: tauri::AppHandle,
    export_file: String,
    platform: String,
    user_id: String,
) -> Result<MigrationResult, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    let allowed_dirs = migration_allowed_dirs(&app);
    migrate_from_indexeddb(db, &export_file, &platform, &user_id, &allowed_dirs).await
}

/// 验证迁移结果
#[tauri::command]
pub async fn verify_migration_command(
    platform: String,
    user_id: String,
) -> Result<MigrationVerification, V2Error> {
    let db = crate::db_v2::get_db_v2()?;
    verify_migration(db, &platform, &user_id).await
}
