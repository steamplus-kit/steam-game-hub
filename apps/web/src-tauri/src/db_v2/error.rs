// V2 统一错误类型
// 提供结构化错误码，便于前端区分错误类型并统一处理。

use serde::Serialize;

/// V2 错误码常量
///
/// 供前端解析错误时使用，虽在本 crate 内可能未被全部引用，
/// 但作为公共 API 需保留。`#[allow(dead_code)]` 抑制未使用告警。
#[allow(dead_code)]
pub mod codes {
    /// V2 数据库未初始化或初始化失败
    pub const DB_NOT_READY: &str = "DB_NOT_READY";
    /// SQL 查询/执行失败
    pub const DB_QUERY_FAILED: &str = "DB_QUERY_FAILED";
    /// 数据库连接失败
    pub const DB_CONNECTION_FAILED: &str = "DB_CONNECTION_FAILED";
    /// 资源未找到
    pub const NOT_FOUND: &str = "NOT_FOUND";
    /// 输入参数无效
    pub const INVALID_INPUT: &str = "INVALID_INPUT";
    /// 迁移失败
    pub const MIGRATION_FAILED: &str = "MIGRATION_FAILED";
    /// 内部错误（未分类）
    pub const INTERNAL: &str = "INTERNAL";
}

/// V2 统一错误类型，序列化为 JSON 供前端解析
///
/// 前端收到的错误结构示例：
/// ```json
/// { "code": "DB_NOT_READY", "message": "V2 数据库未初始化，V2 功能不可用" }
/// ```
#[derive(Debug, Serialize)]
pub struct V2Error {
    pub code: &'static str,
    pub message: String,
}

impl V2Error {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    /// 数据库未就绪错误
    pub fn db_not_ready() -> Self {
        Self::new(codes::DB_NOT_READY, "V2 数据库未初始化，V2 功能不可用")
    }

    /// 从 sqlx::Error 构造查询失败错误
    pub fn from_sqlx(e: sqlx::Error, context: &str) -> Self {
        Self::new(codes::DB_QUERY_FAILED, format!("{}: {}", context, e))
    }
}

impl std::fmt::Display for V2Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for V2Error {}

/// 允许 operations 层返回的 String 错误自动转换为 V2Error
impl From<String> for V2Error {
    fn from(s: String) -> Self {
        Self::new(codes::INTERNAL, s)
    }
}

/// 允许 &str 错误自动转换为 V2Error
impl From<&str> for V2Error {
    fn from(s: &str) -> Self {
        Self::new(codes::INTERNAL, s.to_string())
    }
}
