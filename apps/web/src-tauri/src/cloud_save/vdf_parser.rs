//! VDF (Valve Data Format) 解析器
//!
//! 解析 Steam 云存档相关的 VDF 文件：
//! - `remotecache.vdf` — 云存档文件清单（每个文件的大小、时间戳、SHA、root）
//! - `appinfo.vdf` — 应用 UFS 配置（云存档同步规则）
//!
//! 文件路径:
//! - remotecache.vdf: `{steam_path}/userdata/{account_id}/{app_id}/remotecache.vdf`
//! - appinfo.vdf: `{steam_path}/appcache/appinfo.vdf` (二进制格式，Phase 1 不解析二进制)
//!
//! # remotecache.vdf 格式
//! ```text
//! "1234567"
//! {
//!     "saves/savefile1.dat"
//!     {
//!         "root"        "0"
//!         "size"        "12345"
//!         "localtime"   "1234567890"
//!         "remotetime"  "1234567890"
//!         "sha"         "abcdef0123456789..."
//!     }
//!     "config/settings.cfg"
//!     {
//!         "root"        "3"
//!         "size"        "678"
//!         "localtime"   "1234567890"
//!         "remotetime"  "1234567890"
//!         "sha"         "fedcba9876543210..."
//!     }
//! }
//! ```

use std::collections::HashMap;

// ═══════════════════════════════════════════════════════════════════════
// 通用 VDF 解析器
// ═══════════════════════════════════════════════════════════════════════

/// VDF 值类型
#[derive(Debug, Clone)]
pub enum VdfValue {
    /// 字符串值
    String(String),
    /// 嵌套对象（键值对）
    Object(HashMap<String, VdfValue>),
}

impl VdfValue {
    /// 获取字符串值
    pub fn as_str(&self) -> Option<&str> {
        match self {
            VdfValue::String(s) => Some(s),
            _ => None,
        }
    }

    /// 获取嵌套对象引用
    pub fn as_object(&self) -> Option<&HashMap<String, VdfValue>> {
        match self {
            VdfValue::Object(o) => Some(o),
            _ => None,
        }
    }

    /// 获取数值
    pub fn as_u64(&self) -> Option<u64> {
        self.as_str().and_then(|s| s.parse().ok())
    }

    /// 获取布尔值（"1" = true, "0" = false）
    pub fn as_bool(&self) -> Option<bool> {
        self.as_str().map(|s| s == "1")
    }
}

/// 解析 VDF 文本内容为通用键值树
///
/// 支持 Valve KeyValues 格式，处理引号包裹的键和值、嵌套大括号。
/// 此解析器不依赖外部 crate，基于字符级状态机实现。
pub fn parse_vdf(content: &str) -> Option<HashMap<String, VdfValue>> {
    let mut parser = VdfParser::new(content);
    parser.parse_object()
}

/// VDF 文本解析器（内部状态机）
struct VdfParser<'a> {
    chars: std::str::Chars<'a>,
    peeked: Option<char>,
}

impl<'a> VdfParser<'a> {
    fn new(content: &'a str) -> Self {
        Self {
            chars: content.chars(),
            peeked: None,
        }
    }

    /// 读取下一个字符（跳过空白和注释）
    fn next_char(&mut self) -> Option<char> {
        if let Some(c) = self.peeked.take() {
            return Some(c);
        }

        loop {
            let c = self.chars.next()?;
            if c.is_whitespace() {
                continue;
            }
            // 跳过行注释 //
            if c == '/' {
                let next = self.chars.next();
                if next == Some('/') {
                    // 跳过到行尾
                    for nc in self.chars.by_ref() {
                        if nc == '\n' {
                            break;
                        }
                    }
                    continue;
                } else {
                    // 不是注释，把读到的字符存起来
                    self.peeked = next;
                    return Some(c);
                }
            }
            return Some(c);
        }
    }

    /// 偷看下一个字符但不消费
    fn peek_char(&mut self) -> Option<char> {
        if self.peeked.is_none() {
            self.peeked = self.chars.next();
        }
        self.peeked
    }

    /// 读取引号包裹的字符串
    fn read_quoted_string(&mut self) -> Option<String> {
        // 确保当前字符是引号
        let c = self.next_char()?;
        if c != '"' {
            // 不是引号开头，可能是条件注释，返回 None
            return None;
        }

        let mut result = String::new();
        let mut escaped = false;
        for c in self.chars.by_ref() {
            if escaped {
                match c {
                    'n' => result.push('\n'),
                    't' => result.push('\t'),
                    'r' => result.push('\r'),
                    '\\' => result.push('\\'),
                    '"' => result.push('"'),
                    _ => result.push(c),
                }
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == '"' {
                return Some(result);
            } else {
                result.push(c);
            }
        }
        None
    }

    /// 解析一个对象（大括号内的键值对）
    fn parse_object(&mut self) -> Option<HashMap<String, VdfValue>> {
        let mut map = HashMap::new();

        loop {
            // 偷看下一个有效字符
            let c = self.peek_char()?;

            if c == '}' {
                self.next_char(); // 消费 '}'
                return Some(map);
            }

            // 读取键（引号字符串）
            let key = self.read_quoted_string()?;

            // 偷看下一个字符判断是值还是嵌套对象
            let next = self.peek_char()?;

            if next == '{' {
                self.next_char(); // 消费 '{'
                if let Some(child) = self.parse_object() {
                    map.insert(key, VdfValue::Object(child));
                }
            } else if next == '"' {
                let value = self.read_quoted_string()?;
                map.insert(key, VdfValue::String(value));
            } else {
                // 跳过无法识别的 token
                self.next_char();
            }
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════
// remotecache.vdf 解析
// ═══════════════════════════════════════════════════════════════════════

/// 单个云存档文件信息
#[derive(Debug, Clone, serde::Serialize)]
pub struct RemoteCacheFile {
    /// 文件相对路径（相对于 root 基目录）
    pub path: String,
    /// Root ID（决定基目录）
    pub root: u32,
    /// 文件大小（字节）
    pub size: u64,
    /// 本地修改时间（Unix 时间戳）
    pub localtime: u64,
    /// 云端修改时间（Unix 时间戳）
    pub remotetime: u64,
    /// 文件 SHA 哈希（十六进制字符串）
    pub sha: String,
}

/// 单个 App 的云存档清单
#[derive(Debug, Clone, serde::Serialize)]
pub struct RemoteCacheEntry {
    /// Steam App ID
    pub app_id: u32,
    /// 该 App 的所有云存档文件
    pub files: Vec<RemoteCacheFile>,
}

/// 解析 remotecache.vdf 内容
///
/// # 参数
/// - `content` — VDF 文件文本内容
/// - `app_id` — 该文件对应的 App ID
///
/// # 返回
/// 解析后的云存档清单
pub fn parse_remotecache_vdf(content: &str, app_id: u32) -> Result<RemoteCacheEntry, String> {
    let root_map = parse_vdf(content)
        .ok_or_else(|| "remotecache.vdf 解析失败：无法解析为 VDF 对象".to_string())?;

    let mut files = Vec::new();

    for (path, value) in &root_map {
        // 跳过非对象条目
        let obj = match value.as_object() {
            Some(o) => o,
            None => continue,
        };

        let root = obj
            .get("root")
            .and_then(|v| v.as_str())
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(0);

        let size = obj
            .get("size")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        let localtime = obj
            .get("localtime")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        let remotetime = obj
            .get("remotetime")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        let sha = obj
            .get("sha")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        files.push(RemoteCacheFile {
            path: path.clone(),
            root,
            size,
            localtime,
            remotetime,
            sha,
        });
    }

    // 按路径排序
    files.sort_by(|a, b| a.path.cmp(&b.path));

    Ok(RemoteCacheEntry { app_id, files })
}

// ═══════════════════════════════════════════════════════════════════════
// appinfo.vdf 解析（UFS 配置）
// ═══════════════════════════════════════════════════════════════════════

/// UFS 保存文件规则
#[derive(Debug, Clone, serde::Serialize)]
pub struct UfsSaveFileRule {
    /// Root ID
    pub root: u32,
    /// 搜索路径（相对于 root）
    pub path: String,
    /// 文件匹配模式（通配符，如 "*.sav"）
    pub pattern: String,
    /// 是否递归搜索子目录
    pub recursive: bool,
}

/// App 的云存档 UFS 配置
#[derive(Debug, Clone, serde::Serialize, Default)]
pub struct AppInfoData {
    /// Steam App ID
    pub app_id: u32,
    /// UFS 保存文件规则列表
    pub savefiles: Vec<UfsSaveFileRule>,
    /// 是否启用云存档
    pub cloud_enabled: bool,
}

/// 解析 appinfo.vdf 中的单个 App UFS 配置
///
/// 注意：Steam 的 appinfo.vdf 是二进制 VDF 格式，
/// 此函数解析的是文本 VDF 格式（通常通过 vpktool 或其他工具转换）。
/// Phase 1 仅解析已知格式的文本 VDF。
///
/// # 参数
/// - `content` — VDF 文本内容
/// - `app_id` — App ID
pub fn parse_appinfo_vdf(content: &str, app_id: u32) -> Result<AppInfoData, String> {
    let root_map = parse_vdf(content)
        .ok_or_else(|| "appinfo.vdf 解析失败：无法解析为 VDF 对象".to_string())?;

    let mut data = AppInfoData {
        app_id,
        savefiles: Vec::new(),
        cloud_enabled: false,
    };

    // 尝试找到 appinfo -> {appid} -> ufs -> savefiles 路径
    // 也兼容直接从顶层开始的情况
    let app_node = root_map
        .get(&app_id.to_string())
        .or_else(|| root_map.get("appinfo"))
        .and_then(|v| v.as_object());

    let app_obj = match app_node {
        Some(obj) => obj,
        None => {
            // 如果找不到对应 app_id，尝试直接在顶层找 ufs
            return Ok(data);
        }
    };

    // 查找 ufs 节点
    let ufs = app_obj.get("ufs").and_then(|v| v.as_object());

    if let Some(ufs) = ufs {
        data.cloud_enabled = true;

        // 查找 savefiles 节点
        if let Some(savefiles) = ufs.get("savefiles").and_then(|v| v.as_object()) {
            for (_index, rule_value) in savefiles {
                let rule_obj = match rule_value.as_object() {
                    Some(o) => o,
                    None => continue,
                };

                let root = rule_obj
                    .get("root")
                    .and_then(|v| v.as_str())
                    .and_then(|s| s.parse::<u32>().ok())
                    .unwrap_or(0);

                let path = rule_obj
                    .get("path")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                let pattern = rule_obj
                    .get("pattern")
                    .and_then(|v| v.as_str())
                    .unwrap_or("*")
                    .to_string();

                let recursive = rule_obj
                    .get("recursive")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                data.savefiles.push(UfsSaveFileRule {
                    root,
                    path,
                    pattern,
                    recursive,
                });
            }
        }
    }

    Ok(data)
}

// ═══════════════════════════════════════════════════════════════════════
// appinfo.vdf 二进制解析（Phase 3）
// ═══════════════════════════════════════════════════════════════════════

/// appinfo.vdf 二进制格式 Magic 版本号
const APPINFO_MAGIC_V28: u32 = 0x07564426; // 版本 28（旧格式，带 section ID）
const APPINFO_MAGIC_V29: u32 = 0x07564427; // 版本 29（简化格式，无 section ID）
const APPINFO_MAGIC_V40: u32 = 0x07564428; // 版本 40（带字符串表）

/// 二进制 VDF 类型标记
const BVDF_TYPE_SECTION: u8 = 0x00; // 嵌套对象
const BVDF_TYPE_STRING: u8 = 0x01; // 字符串值
const BVDF_TYPE_INT32: u8 = 0x02; // 32 位整数
const BVDF_TYPE_INT64: u8 = 0x07; // 64 位整数
const BVDF_TYPE_END: u8 = 0x08; // 节结束标记

/// 二进制 VDF 读取器
///
/// 封装字节切片的顺序读取，提供边界检查和基本类型读取。
struct BinaryVdfReader<'a> {
    data: &'a [u8],
    offset: usize,
}

impl<'a> BinaryVdfReader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self { data, offset: 0 }
    }

    /// 读取 u8
    fn read_u8(&mut self) -> Result<u8, String> {
        if self.offset >= self.data.len() {
            return Err("读取 u8 越界".to_string());
        }
        let val = self.data[self.offset];
        self.offset += 1;
        Ok(val)
    }

    /// 读取 u32（小端序）
    fn read_u32(&mut self) -> Result<u32, String> {
        if self.offset + 4 > self.data.len() {
            return Err("读取 u32 越界".to_string());
        }
        let val = u32::from_le_bytes([
            self.data[self.offset],
            self.data[self.offset + 1],
            self.data[self.offset + 2],
            self.data[self.offset + 3],
        ]);
        self.offset += 4;
        Ok(val)
    }

    /// 读取 u64（小端序）
    fn read_u64(&mut self) -> Result<u64, String> {
        if self.offset + 8 > self.data.len() {
            return Err("读取 u64 越界".to_string());
        }
        let val = u64::from_le_bytes([
            self.data[self.offset],
            self.data[self.offset + 1],
            self.data[self.offset + 2],
            self.data[self.offset + 3],
            self.data[self.offset + 4],
            self.data[self.offset + 5],
            self.data[self.offset + 6],
            self.data[self.offset + 7],
        ]);
        self.offset += 8;
        Ok(val)
    }

    /// 读取指定长度的字节切片
    #[allow(dead_code)]
    fn read_bytes(&mut self, n: usize) -> Result<&'a [u8], String> {
        if self.offset + n > self.data.len() {
            return Err(format!("读取 {} 字节越界", n));
        }
        let slice = &self.data[self.offset..self.offset + n];
        self.offset += n;
        Ok(slice)
    }

    /// 跳过指定长度的字节
    fn skip(&mut self, n: usize) -> Result<(), String> {
        if self.offset + n > self.data.len() {
            return Err(format!("跳过 {} 字节越界", n));
        }
        self.offset += n;
        Ok(())
    }

    /// 读取 null 结尾的 UTF-8 字符串
    fn read_null_string(&mut self) -> Result<String, String> {
        let start = self.offset;
        while self.offset < self.data.len() {
            if self.data[self.offset] == 0 {
                let slice = &self.data[start..self.offset];
                self.offset += 1; // 跳过 null 终止符
                return String::from_utf8(slice.to_vec())
                    .map_err(|e| format!("UTF-8 解码失败: {}", e));
            }
            self.offset += 1;
        }
        Err("读取 null 字符串越界：未找到终止符".to_string())
    }

    /// 获取当前偏移量
    fn position(&self) -> usize {
        self.offset
    }

    /// 剩余字节数
    #[allow(dead_code)]
    fn remaining(&self) -> usize {
        self.data.len().saturating_sub(self.offset)
    }
}

/// 二进制 VDF 值类型（用于 appinfo.vdf 内部解析）
#[derive(Debug, Clone)]
enum BinaryVdfValue {
    String(String),
    Int32(u32),
    Int64(u64),
    Section(HashMap<String, BinaryVdfValue>),
}

impl BinaryVdfValue {
    /// 获取字符串引用
    fn as_str(&self) -> Option<&str> {
        match self {
            BinaryVdfValue::String(s) => Some(s),
            _ => None,
        }
    }

    /// 获取嵌套对象引用
    fn as_section(&self) -> Option<&HashMap<String, BinaryVdfValue>> {
        match self {
            BinaryVdfValue::Section(s) => Some(s),
            _ => None,
        }
    }

    /// 获取 u32 值（兼容 Int32 和字符串数字）
    fn as_u32_val(&self) -> Option<u32> {
        match self {
            BinaryVdfValue::Int32(n) => Some(*n),
            BinaryVdfValue::String(s) => s.parse().ok(),
            _ => None,
        }
    }

    /// 获取布尔值（兼容 Int32 和字符串 "1"/"0"）
    fn as_bool_val(&self) -> Option<bool> {
        match self {
            BinaryVdfValue::Int32(n) => Some(*n != 0),
            BinaryVdfValue::String(s) => Some(s == "1"),
            _ => None,
        }
    }
}

// ─────────────────────────────────────────────────────────────────────────
// VDF section 解析（v28/v29：内联字符串）
// ─────────────────────────────────────────────────────────────────────────

/// 解析二进制 VDF section（v28/v29 格式，内联 null 结尾字符串）
///
/// # 参数
/// - `reader` — 二进制读取器
/// - `root_section` — 是否为根 section（v28 根 section 结尾有额外 0x08 字节）
fn parse_bvdf_section(
    reader: &mut BinaryVdfReader,
    root_section: bool,
) -> Result<HashMap<String, BinaryVdfValue>, String> {
    let mut map = HashMap::new();

    loop {
        let type_byte = reader.read_u8()?;

        match type_byte {
            BVDF_TYPE_SECTION => {
                let key = reader.read_null_string()?;
                let sub = parse_bvdf_section(reader, false)?;
                map.insert(key, BinaryVdfValue::Section(sub));
            }
            BVDF_TYPE_STRING => {
                let key = reader.read_null_string()?;
                let value = reader.read_null_string()?;
                map.insert(key, BinaryVdfValue::String(value));
            }
            BVDF_TYPE_INT32 => {
                let key = reader.read_null_string()?;
                let value = reader.read_u32()?;
                map.insert(key, BinaryVdfValue::Int32(value));
            }
            BVDF_TYPE_INT64 => {
                let key = reader.read_null_string()?;
                let value = reader.read_u64()?;
                map.insert(key, BinaryVdfValue::Int64(value));
            }
            BVDF_TYPE_END => {
                if root_section {
                    // v28 根 section 结尾有两个 0x08 字节
                    reader.skip(1)?;
                }
                break;
            }
            _ => {
                return Err(format!(
                    "未知二进制 VDF 类型: 0x{:02x} (offset={})",
                    type_byte,
                    reader.position()
                ));
            }
        }
    }

    Ok(map)
}

// ─────────────────────────────────────────────────────────────────────────
// VDF section 解析（v40：字符串表索引）
// ─────────────────────────────────────────────────────────────────────────

/// 解析二进制 VDF section（v40 格式，使用字符串表索引）
///
/// v40 格式中，键和字符串值都是 u32 索引，指向文件末尾的字符串表。
fn parse_bvdf_section_v40(
    reader: &mut BinaryVdfReader,
    string_table: &[String],
) -> Result<HashMap<String, BinaryVdfValue>, String> {
    let mut map = HashMap::new();

    loop {
        let type_byte = reader.read_u8()?;

        match type_byte {
            BVDF_TYPE_SECTION => {
                let key_idx = reader.read_u32()? as usize;
                let key = string_table
                    .get(key_idx)
                    .ok_or_else(|| format!("字符串表索引越界: {}", key_idx))?
                    .clone();
                let sub = parse_bvdf_section_v40(reader, string_table)?;
                map.insert(key, BinaryVdfValue::Section(sub));
            }
            BVDF_TYPE_STRING => {
                let key_idx = reader.read_u32()? as usize;
                let key = string_table
                    .get(key_idx)
                    .ok_or_else(|| format!("字符串表索引越界: {}", key_idx))?
                    .clone();
                let val_idx = reader.read_u32()? as usize;
                let value = string_table
                    .get(val_idx)
                    .ok_or_else(|| format!("字符串表索引越界: {}", val_idx))?
                    .clone();
                map.insert(key, BinaryVdfValue::String(value));
            }
            BVDF_TYPE_INT32 => {
                let key_idx = reader.read_u32()? as usize;
                let key = string_table
                    .get(key_idx)
                    .ok_or_else(|| format!("字符串表索引越界: {}", key_idx))?
                    .clone();
                let value = reader.read_u32()?;
                map.insert(key, BinaryVdfValue::Int32(value));
            }
            BVDF_TYPE_INT64 => {
                let key_idx = reader.read_u32()? as usize;
                let key = string_table
                    .get(key_idx)
                    .ok_or_else(|| format!("字符串表索引越界: {}", key_idx))?
                    .clone();
                let value = reader.read_u64()?;
                map.insert(key, BinaryVdfValue::Int64(value));
            }
            BVDF_TYPE_END => {
                break;
            }
            _ => {
                return Err(format!(
                    "未知二进制 VDF 类型: 0x{:02x} (offset={})",
                    type_byte,
                    reader.position()
                ));
            }
        }
    }

    Ok(map)
}

// ─────────────────────────────────────────────────────────────────────────
// VDF section 跳过（用于跳过非目标 App）
// ─────────────────────────────────────────────────────────────────────────

/// 跳过二进制 VDF section（v28/v29 格式）
fn skip_bvdf_section(reader: &mut BinaryVdfReader, root_section: bool) -> Result<(), String> {
    loop {
        let type_byte = reader.read_u8()?;

        match type_byte {
            BVDF_TYPE_SECTION => {
                reader.read_null_string()?; // 跳过 key
                skip_bvdf_section(reader, false)?;
            }
            BVDF_TYPE_STRING => {
                reader.read_null_string()?; // 跳过 key
                reader.read_null_string()?; // 跳过 value
            }
            BVDF_TYPE_INT32 => {
                reader.read_null_string()?; // 跳过 key
                reader.skip(4)?;
            }
            BVDF_TYPE_INT64 => {
                reader.read_null_string()?; // 跳过 key
                reader.skip(8)?;
            }
            BVDF_TYPE_END => {
                if root_section {
                    reader.skip(1)?;
                }
                break;
            }
            _ => {
                return Err(format!(
                    "跳过 VDF 时遇到未知类型: 0x{:02x} (offset={})",
                    type_byte,
                    reader.position()
                ));
            }
        }
    }
    Ok(())
}

/// 跳过二进制 VDF section（v40 格式）
fn skip_bvdf_section_v40(reader: &mut BinaryVdfReader) -> Result<(), String> {
    loop {
        let type_byte = reader.read_u8()?;

        match type_byte {
            BVDF_TYPE_SECTION => {
                reader.skip(4)?; // 跳过 key（u32 索引）
                skip_bvdf_section_v40(reader)?;
            }
            BVDF_TYPE_STRING => {
                reader.skip(4)?; // 跳过 key（u32 索引）
                reader.skip(4)?; // 跳过 value（u32 索引）
            }
            BVDF_TYPE_INT32 => {
                reader.skip(4)?; // 跳过 key（u32 索引）
                reader.skip(4)?; // 跳过 value（u32）
            }
            BVDF_TYPE_INT64 => {
                reader.skip(4)?; // 跳过 key（u32 索引）
                reader.skip(8)?; // 跳过 value（u64）
            }
            BVDF_TYPE_END => {
                break;
            }
            _ => {
                return Err(format!(
                    "跳过 VDF 时遇到未知类型: 0x{:02x} (offset={})",
                    type_byte,
                    reader.position()
                ));
            }
        }
    }
    Ok(())
}

/// 跳过 v28 格式的 section 列表（带 section ID）
fn skip_v28_section_list(reader: &mut BinaryVdfReader) -> Result<(), String> {
    loop {
        let section_id = reader.read_u8()?;
        if section_id == 0 {
            break; // section 列表结束
        }
        reader.skip(1)?; // 跳过 0x00 字节（section ID 高字节）
        reader.read_null_string()?; // 跳过 section 名称
        skip_bvdf_section(reader, true)?; // 跳过根 section（有额外 0x08）
    }
    Ok(())
}

// ─────────────────────────────────────────────────────────────────────────
// 字符串表读取（v40）
// ─────────────────────────────────────────────────────────────────────────

/// 读取 v40 格式的字符串表
///
/// 字符串表位于所有 App 条目之后（app_id=0 标记之后），格式：
/// - u32: 字符串数量
/// - 每个字符串: null 结尾的 UTF-8 字符串
fn read_string_table(reader: &mut BinaryVdfReader) -> Result<Vec<String>, String> {
    let count = reader.read_u32()? as usize;
    let mut table = Vec::with_capacity(count);

    for i in 0..count {
        let s = reader
            .read_null_string()
            .map_err(|e| format!("读取字符串表第 {} 项失败: {}", i, e))?;
        table.push(s);
    }

    tracing::debug!("appinfo.vdf 字符串表: {} 个字符串", table.len());
    Ok(table)
}

// ─────────────────────────────────────────────────────────────────────────
// UFS 配置提取
// ─────────────────────────────────────────────────────────────────────────

/// 从解析后的 VDF 树中提取 UFS 云存档配置
fn extract_ufs_config(
    sections: &HashMap<String, BinaryVdfValue>,
    app_id: u32,
) -> AppInfoData {
    let mut data = AppInfoData {
        app_id,
        savefiles: Vec::new(),
        cloud_enabled: false,
    };

    // 查找 ufs 节点
    let ufs = match sections.get("ufs").and_then(|v| v.as_section()) {
        Some(u) => u,
        None => return data,
    };

    data.cloud_enabled = true;

    // 查找 savefiles 节点
    let savefiles = match ufs.get("savefiles").and_then(|v| v.as_section()) {
        Some(s) => s,
        None => return data,
    };

    // 解析每条保存规则
    for (_index, rule_value) in savefiles {
        let rule = match rule_value.as_section() {
            Some(r) => r,
            None => continue,
        };

        let root = rule.get("root").and_then(|v| v.as_u32_val()).unwrap_or(0);

        let path = rule
            .get("path")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let pattern = rule
            .get("pattern")
            .and_then(|v| v.as_str())
            .unwrap_or("*")
            .to_string();

        let recursive = rule.get("recursive").and_then(|v| v.as_bool_val()).unwrap_or(false);

        data.savefiles.push(UfsSaveFileRule {
            root,
            path,
            pattern,
            recursive,
        });
    }

    data
}

// ─────────────────────────────────────────────────────────────────────────
// appinfo.vdf 二进制解析主入口
// ─────────────────────────────────────────────────────────────────────────

/// 解析 appinfo.vdf 二进制文件，提取指定 App 的 UFS 配置
///
/// 支持 Steam appinfo.vdf 的三个版本：
/// - v28 (0x07564426) — 旧格式，带 section ID
/// - v29 (0x07564427) — 简化格式，无 section ID
/// - v40 (0x07564428) — 新格式，带字符串表（键和字符串值为 u32 索引）
///
/// # 参数
/// - `data` — appinfo.vdf 文件的完整二进制内容
/// - `target_app_id` — 目标 App ID
///
/// # 返回
/// 解析后的 UFS 配置；如果未找到目标 App，返回空配置
pub fn parse_appinfo_vdf_binary(data: &[u8], target_app_id: u32) -> Result<AppInfoData, String> {
    if data.len() < 8 {
        return Err("appinfo.vdf 文件过小（< 8 字节），无法解析头部".to_string());
    }

    let mut reader = BinaryVdfReader::new(data);

    // 读取头部
    let magic = reader.read_u32()?;
    let _universe = reader.read_u32()?;

    tracing::debug!(
        "appinfo.vdf 头部: magic=0x{:08x}, universe=0x{:08x}, 文件大小={} 字节",
        magic,
        _universe,
        data.len()
    );

    match magic {
        APPINFO_MAGIC_V28 => parse_appinfo_v28(&mut reader, target_app_id),
        APPINFO_MAGIC_V29 => parse_appinfo_v29(&mut reader, target_app_id),
        APPINFO_MAGIC_V40 => parse_appinfo_v40(&mut reader, target_app_id),
        _ => Err(format!(
            "未知的 appinfo.vdf 版本: 0x{:08x}（支持: 0x{:08x}, 0x{:08x}, 0x{:08x}）",
            magic, APPINFO_MAGIC_V28, APPINFO_MAGIC_V29, APPINFO_MAGIC_V40
        )),
    }
}

/// 解析 v28 格式 appinfo.vdf（带 section ID）
fn parse_appinfo_v28(
    reader: &mut BinaryVdfReader,
    target_app_id: u32,
) -> Result<AppInfoData, String> {
    loop {
        let app_id = reader.read_u32()?;
        if app_id == 0 {
            break; // App 列表结束
        }

        // 读取 App 头部（44 字节: size + state + last_update + access_token + checksum + change_number）
        let _size = reader.read_u32()?;
        let _state = reader.read_u32()?;
        let _last_update = reader.read_u32()?;
        let _access_token = reader.read_u64()?;
        reader.skip(20)?; // checksum (SHA1)
        let _change_number = reader.read_u32()?;

        if app_id == target_app_id {
            // 解析目标 App 的 section 列表
            let mut all_sections = HashMap::new();

            loop {
                let section_id = reader.read_u8()?;
                if section_id == 0 {
                    break;
                }
                reader.skip(1)?; // 跳过 0x00 字节
                let section_name = reader.read_null_string()?;
                let section_data = parse_bvdf_section(reader, true)?;

                // 只保留我们关心的 section（ufs）
                if section_name == "ufs" {
                    all_sections.insert("ufs".to_string(), BinaryVdfValue::Section(section_data));
                } else {
                    // 其他 section 不保留，但需要正确解析以推进 offset
                    // parse_bvdf_section 已经消费了数据，这里不需要额外操作
                }
            }

            tracing::debug!("appinfo.vdf v28: 找到 App {} 的配置", target_app_id);
            return Ok(extract_ufs_config(&all_sections, target_app_id));
        } else {
            // 跳过非目标 App 的 section 列表
            skip_v28_section_list(reader)?;
        }
    }

    tracing::debug!("appinfo.vdf v28: 未找到 App {}", target_app_id);
    Ok(AppInfoData {
        app_id: target_app_id,
        savefiles: Vec::new(),
        cloud_enabled: false,
    })
}

/// 解析 v29 格式 appinfo.vdf（无 section ID，内联字符串）
fn parse_appinfo_v29(
    reader: &mut BinaryVdfReader,
    target_app_id: u32,
) -> Result<AppInfoData, String> {
    loop {
        let app_id = reader.read_u32()?;
        if app_id == 0 {
            break;
        }

        // 读取 App 头部（44 字节）
        let _size = reader.read_u32()?;
        let _state = reader.read_u32()?;
        let _last_update = reader.read_u32()?;
        let _access_token = reader.read_u64()?;
        reader.skip(20)?; // checksum
        let _change_number = reader.read_u32()?;

        if app_id == target_app_id {
            // 解析目标 App 的 VDF 数据
            let sections = parse_bvdf_section(reader, false)?;
            tracing::debug!("appinfo.vdf v29: 找到 App {} 的配置", target_app_id);
            return Ok(extract_ufs_config(&sections, target_app_id));
        } else {
            // 跳过非目标 App
            skip_bvdf_section(reader, false)?;
        }
    }

    tracing::debug!("appinfo.vdf v29: 未找到 App {}", target_app_id);
    Ok(AppInfoData {
        app_id: target_app_id,
        savefiles: Vec::new(),
        cloud_enabled: false,
    })
}

/// 解析 v40 格式 appinfo.vdf（带字符串表）
///
/// v40 格式的字符串表位于所有 App 条目之后。解析分两步：
/// 1. 第一遍扫描：跳过所有 App 条目，定位字符串表并读取
/// 2. 第二遍：回到目标 App 位置，使用字符串表解析 VDF 数据
fn parse_appinfo_v40(
    reader: &mut BinaryVdfReader,
    target_app_id: u32,
) -> Result<AppInfoData, String> {
    // 第一遍：扫描所有 App，记录目标 App 的 VDF 数据偏移
    let mut target_vdf_offset: Option<usize> = None;

    loop {
        let app_id = reader.read_u32()?;
        if app_id == 0 {
            break;
        }

        // 读取 App 头部（44 字节）
        let _size = reader.read_u32()?;
        let _state = reader.read_u32()?;
        let _last_update = reader.read_u32()?;
        let _access_token = reader.read_u64()?;
        reader.skip(20)?; // checksum
        let _change_number = reader.read_u32()?;

        if app_id == target_app_id {
            target_vdf_offset = Some(reader.position());
        }

        // 跳过 VDF 数据（v40 格式，键为 u32 索引）
        skip_bvdf_section_v40(reader)?;
    }

    // 读取字符串表（位于 app_id=0 之后）
    let string_table = read_string_table(reader)?;

    tracing::debug!(
        "appinfo.vdf v40: 字符串表已加载（{} 项），目标 App {} VDF 偏移: {:?}",
        string_table.len(),
        target_app_id,
        target_vdf_offset
    );

    if let Some(vdf_offset) = target_vdf_offset {
        // 回到目标 App 的 VDF 数据位置
        reader.offset = vdf_offset;

        // 使用字符串表解析 VDF 数据
        let sections = parse_bvdf_section_v40(reader, &string_table)?;
        tracing::debug!("appinfo.vdf v40: 找到 App {} 的配置", target_app_id);
        return Ok(extract_ufs_config(&sections, target_app_id));
    }

    tracing::debug!("appinfo.vdf v40: 未找到 App {}", target_app_id);
    Ok(AppInfoData {
        app_id: target_app_id,
        savefiles: Vec::new(),
        cloud_enabled: false,
    })
}

// ─────────────────────────────────────────────────────────────────────────
// appinfo.vdf 文件路径与读取
// ─────────────────────────────────────────────────────────────────────────

/// 获取 appinfo.vdf 文件路径
///
/// 路径: `{steam_path}/appcache/appinfo.vdf`
pub fn get_appinfo_vdf_path(steam_path: &str) -> std::path::PathBuf {
    std::path::PathBuf::from(steam_path)
        .join("appcache")
        .join("appinfo.vdf")
}

/// 读取并解析 appinfo.vdf，提取指定 App 的 UFS 配置
///
/// # 参数
/// - `steam_path` — Steam 安装路径
/// - `app_id` — 目标 App ID
///
/// # 返回
/// 解析后的 UFS 配置。如果文件不存在或解析失败，返回空配置。
pub fn read_appinfo_vdf(steam_path: &str, app_id: u32) -> Result<AppInfoData, String> {
    let vdf_path = get_appinfo_vdf_path(steam_path);

    if !vdf_path.exists() {
        tracing::debug!(
            "appinfo.vdf 不存在: {}（可能 Steam 未缓存过应用信息）",
            vdf_path.display()
        );
        return Ok(AppInfoData {
            app_id,
            savefiles: Vec::new(),
            cloud_enabled: false,
        });
    }

    let data = std::fs::read(&vdf_path)
        .map_err(|e| format!("读取 appinfo.vdf 失败 ({}): {}", vdf_path.display(), e))?;

    parse_appinfo_vdf_binary(&data, app_id)
}

// ═══════════════════════════════════════════════════════════════════════
// 文件路径解析辅助
// ═══════════════════════════════════════════════════════════════════════

/// 获取 remotecache.vdf 文件路径
///
/// 路径: `{steam_path}/userdata/{account_id}/{app_id}/remotecache.vdf`
pub fn get_remotecache_vdf_path(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
) -> std::path::PathBuf {
    std::path::PathBuf::from(steam_path)
        .join("userdata")
        .join(account_id.to_string())
        .join(app_id.to_string())
        .join("remotecache.vdf")
}

/// 读取并解析指定 App 的 remotecache.vdf
pub fn read_remotecache_vdf(
    steam_path: &str,
    account_id: u32,
    app_id: u32,
) -> Result<RemoteCacheEntry, String> {
    let vdf_path = get_remotecache_vdf_path(steam_path, account_id, app_id);

    if !vdf_path.exists() {
        return Err(format!(
            "remotecache.vdf 不存在: {}（该游戏可能未启用云存档或从未同步过）",
            vdf_path.display()
        ));
    }

    let content = std::fs::read_to_string(&vdf_path)
        .map_err(|e| format!("读取 remotecache.vdf 失败 ({}): {}", vdf_path.display(), e))?;

    parse_remotecache_vdf(&content, app_id)
}

/// 列出用户 userdata 目录下所有有云存档的 App ID
///
/// 扫描 `{steam_path}/userdata/{account_id}/` 下的子目录，
/// 检查哪些包含 remotecache.vdf 文件
pub fn list_cloud_save_apps(
    steam_path: &str,
    account_id: u32,
) -> Result<Vec<u32>, String> {
    let userdata_dir = std::path::PathBuf::from(steam_path)
        .join("userdata")
        .join(account_id.to_string());

    if !userdata_dir.exists() {
        return Err(format!(
            "用户数据目录不存在: {}",
            userdata_dir.display()
        ));
    }

    let mut app_ids = Vec::new();

    let entries = std::fs::read_dir(&userdata_dir)
        .map_err(|e| format!("读取用户数据目录失败: {}", e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("读取目录项失败: {}", e))?;
        let path = entry.path();

        // 只处理数字命名的目录
        let dir_name = match path.file_name().and_then(|n| n.to_str()) {
            Some(n) => n,
            None => continue,
        };

        let app_id: u32 = match dir_name.parse() {
            Ok(id) => id,
            Err(_) => continue,
        };

        // 检查是否包含 remotecache.vdf
        let remotecache = path.join("remotecache.vdf");
        if remotecache.exists() {
            app_ids.push(app_id);
        }
    }

    app_ids.sort();
    Ok(app_ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_vdf_simple() {
        let vdf = r#""key1"    "value1"
"key2"    "value2""#;
        let result = parse_vdf(vdf).unwrap();
        assert_eq!(result.get("key1").and_then(|v| v.as_str()), Some("value1"));
        assert_eq!(result.get("key2").and_then(|v| v.as_str()), Some("value2"));
    }

    #[test]
    fn test_parse_vdf_nested() {
        let vdf = r#""parent"
{
    "child1"    "val1"
    "child2"    "val2"
}"#;
        let result = parse_vdf(vdf).unwrap();
        let parent = result.get("parent").and_then(|v| v.as_object()).unwrap();
        assert_eq!(parent.get("child1").and_then(|v| v.as_str()), Some("val1"));
    }

    #[test]
    fn test_parse_remotecache_vdf() {
        let vdf = r#""1234567"
{
    "saves/savefile1.dat"
    {
        "root"        "0"
        "size"        "12345"
        "localtime"   "1609459200"
        "remotetime"  "1609459200"
        "sha"         "abcdef0123456789"
    }
    "config/settings.cfg"
    {
        "root"        "3"
        "size"        "678"
        "localtime"   "1609459200"
        "remotetime"  "1609459200"
        "sha"         "fedcba9876543210"
    }
}"#;
        let entry = parse_remotecache_vdf(vdf, 1234567).unwrap();
        assert_eq!(entry.app_id, 1234567);
        assert_eq!(entry.files.len(), 2);
        // 按路径排序后 config/settings.cfg 在前
        assert_eq!(entry.files[0].path, "config/settings.cfg");
        assert_eq!(entry.files[0].root, 3);
        assert_eq!(entry.files[0].size, 678);
        assert_eq!(entry.files[1].path, "saves/savefile1.dat");
        assert_eq!(entry.files[1].root, 0);
        assert_eq!(entry.files[1].sha, "abcdef0123456789");
    }

    #[test]
    fn test_parse_remotecache_vdf_empty() {
        let vdf = r#""1234567"
{
}"#;
        let entry = parse_remotecache_vdf(vdf, 1234567).unwrap();
        assert_eq!(entry.app_id, 1234567);
        assert!(entry.files.is_empty());
    }

    #[test]
    fn test_parse_appinfo_vdf() {
        let vdf = r#""1234567"
{
    "ufs"
    {
        "savefiles"
        {
            "0"
            {
                "root"        "0"
                "path"        "saves/"
                "pattern"     "*.dat"
                "recursive"   "1"
            }
            "1"
            {
                "root"        "0"
                "path"        ""
                "pattern"     "*.cfg"
                "recursive"   "0"
            }
        }
    }
}"#;
        let data = parse_appinfo_vdf(vdf, 1234567).unwrap();
        assert_eq!(data.app_id, 1234567);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 2);
        assert_eq!(data.savefiles[0].path, "saves/");
        assert_eq!(data.savefiles[0].pattern, "*.dat");
        assert!(data.savefiles[0].recursive);
        assert!(!data.savefiles[1].recursive);
    }

    #[test]
    fn test_parse_appinfo_vdf_no_ufs() {
        let vdf = r#""1234567"
{
    "common"
    {
        "name"    "Test Game"
    }
}"#;
        let data = parse_appinfo_vdf(vdf, 1234567).unwrap();
        assert!(!data.cloud_enabled);
        assert!(data.savefiles.is_empty());
    }

    #[test]
    fn test_parse_vdf_with_comments() {
        let vdf = r#"// This is a comment
"key1"    "value1"
// Another comment
"key2"    "value2""#;
        let result = parse_vdf(vdf).unwrap();
        assert_eq!(result.get("key1").and_then(|v| v.as_str()), Some("value1"));
        assert_eq!(result.get("key2").and_then(|v| v.as_str()), Some("value2"));
    }

    #[test]
    fn test_parse_vdf_escaped_quotes() {
        let vdf = r#""path"    "C:\\Games\\Steam""#;
        let result = parse_vdf(vdf).unwrap();
        assert_eq!(
            result.get("path").and_then(|v| v.as_str()),
            Some("C:\\Games\\Steam")
        );
    }

    // ───────────────────────────────────────────────────────────────────
    // 二进制 appinfo.vdf 解析测试（Phase 3）
    // ───────────────────────────────────────────────────────────────────

    /// 构建二进制 appinfo.vdf 文件的辅助函数
    struct AppInfoBinaryBuilder {
        data: Vec<u8>,
    }

    impl AppInfoBinaryBuilder {
        fn new(magic: u32) -> Self {
            let mut data = Vec::new();
            data.extend_from_slice(&magic.to_le_bytes());
            data.extend_from_slice(&0x00000001u32.to_le_bytes()); // universe
            Self { data }
        }

        /// 添加一个 App 条目（头部 + VDF 数据）
        fn add_app(&mut self, app_id: u32, vdf_data: &[u8]) {
            self.data.extend_from_slice(&app_id.to_le_bytes());
            // App 头部 (44 bytes)
            self.data.extend_from_slice(&0u32.to_le_bytes()); // size
            self.data.extend_from_slice(&0u32.to_le_bytes()); // state
            self.data.extend_from_slice(&0u32.to_le_bytes()); // last_update
            self.data.extend_from_slice(&0u64.to_le_bytes()); // access_token
            self.data.extend_from_slice(&[0u8; 20]); // checksum
            self.data.extend_from_slice(&0u32.to_le_bytes()); // change_number
            // VDF 数据
            self.data.extend_from_slice(vdf_data);
        }

        /// 添加 App 列表结束标记
        fn finish_apps(&mut self) {
            self.data.extend_from_slice(&0u32.to_le_bytes()); // app_id = 0
        }

        /// 追加原始字节（用于字符串表等）
        fn append_raw(&mut self, raw: &[u8]) {
            self.data.extend_from_slice(raw);
        }

        fn build(&self) -> &[u8] {
            &self.data
        }
    }

    /// 构建 v29 格式的 UFS VDF 数据（内联字符串）
    fn build_v29_ufs_vdf() -> Vec<u8> {
        let mut vdf = Vec::new();
        // section "ufs"
        vdf.push(0x00);
        vdf.extend_from_slice(b"ufs\0");
        // section "savefiles"
        vdf.push(0x00);
        vdf.extend_from_slice(b"savefiles\0");
        // section "0"
        vdf.push(0x00);
        vdf.extend_from_slice(b"0\0");
        // string "root" = "0"
        vdf.push(0x01);
        vdf.extend_from_slice(b"root\0");
        vdf.extend_from_slice(b"0\0");
        // string "path" = "saves/"
        vdf.push(0x01);
        vdf.extend_from_slice(b"path\0");
        vdf.extend_from_slice(b"saves/\0");
        // string "pattern" = "*.dat"
        vdf.push(0x01);
        vdf.extend_from_slice(b"pattern\0");
        vdf.extend_from_slice(b"*.dat\0");
        // string "recursive" = "1"
        vdf.push(0x01);
        vdf.extend_from_slice(b"recursive\0");
        vdf.extend_from_slice(b"1\0");
        // 结束标记（4 层嵌套，4 个 0x08）
        vdf.push(0x08); // end "0"
        vdf.push(0x08); // end "savefiles"
        vdf.push(0x08); // end "ufs"
        vdf.push(0x08); // end top-level
        vdf
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v29() {
        let vdf_data = build_v29_ufs_vdf();
        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        builder.add_app(1234567, &vdf_data);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 1234567).unwrap();

        assert_eq!(data.app_id, 1234567);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 1);
        assert_eq!(data.savefiles[0].root, 0);
        assert_eq!(data.savefiles[0].path, "saves/");
        assert_eq!(data.savefiles[0].pattern, "*.dat");
        assert!(data.savefiles[0].recursive);
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v29_multiple_apps() {
        let vdf_data = build_v29_ufs_vdf();
        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        // 添加多个 App，目标 App 在中间
        builder.add_app(111, &Vec::new()); // 空 VDF（仅 0x08 结束标记）
        builder.add_app(222, &vdf_data); // 目标
        builder.add_app(333, &Vec::new());
        builder.finish_apps();

        // 需要修复：空 VDF 需要至少一个 0x08
        let empty_vdf = vec![0x08u8];

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        builder.add_app(111, &empty_vdf);
        builder.add_app(222, &vdf_data);
        builder.add_app(333, &empty_vdf);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 222).unwrap();

        assert_eq!(data.app_id, 222);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 1);
        assert_eq!(data.savefiles[0].path, "saves/");
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v29_not_found() {
        let vdf_data = build_v29_ufs_vdf();
        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        builder.add_app(1234567, &vdf_data);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 9999999).unwrap();

        assert_eq!(data.app_id, 9999999);
        assert!(!data.cloud_enabled);
        assert!(data.savefiles.is_empty());
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v29_no_ufs() {
        // VDF 数据中没有 ufs section，只有 common
        let mut vdf = Vec::new();
        vdf.push(0x00); // section
        vdf.extend_from_slice(b"common\0");
        vdf.push(0x01); // string
        vdf.extend_from_slice(b"name\0");
        vdf.extend_from_slice(b"Test Game\0");
        vdf.push(0x08); // end "common"
        vdf.push(0x08); // end top-level

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        builder.add_app(1234567, &vdf);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 1234567).unwrap();

        assert_eq!(data.app_id, 1234567);
        assert!(!data.cloud_enabled);
        assert!(data.savefiles.is_empty());
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v28() {
        // v28 格式：带 section ID
        let mut vdf = Vec::new();
        // Section "ufs" (section_id = 4)
        vdf.push(0x04); // section_id
        vdf.push(0x00); // 0x00 字节
        vdf.extend_from_slice(b"ufs\0"); // section name
        // Root section data (root_section=true，有额外 0x08)
        vdf.push(0x00); // section
        vdf.extend_from_slice(b"savefiles\0");
        vdf.push(0x00); // section
        vdf.extend_from_slice(b"0\0");
        vdf.push(0x01); // string
        vdf.extend_from_slice(b"root\0");
        vdf.extend_from_slice(b"0\0");
        vdf.push(0x01); // string
        vdf.extend_from_slice(b"path\0");
        vdf.extend_from_slice(b"saves/\0");
        vdf.push(0x01); // string
        vdf.extend_from_slice(b"pattern\0");
        vdf.extend_from_slice(b"*.dat\0");
        vdf.push(0x01); // string
        vdf.extend_from_slice(b"recursive\0");
        vdf.extend_from_slice(b"1\0");
        vdf.push(0x08); // end "0"
        vdf.push(0x08); // end "savefiles"
        vdf.push(0x08); // end "ufs" content
        vdf.push(0x08); // extra 0x08 (root section)
        vdf.push(0x00); // end of section list

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V28);
        builder.add_app(1234567, &vdf);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 1234567).unwrap();

        assert_eq!(data.app_id, 1234567);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 1);
        assert_eq!(data.savefiles[0].path, "saves/");
        assert_eq!(data.savefiles[0].pattern, "*.dat");
        assert!(data.savefiles[0].recursive);
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v40() {
        // v40 格式：带字符串表
        // 字符串表
        let strings: &[&[u8]] = &[
            b"ufs\0",
            b"savefiles\0",
            b"0\0",
            b"root\0",
            b"0\0",
            b"path\0",
            b"saves/\0",
            b"pattern\0",
            b"*.dat\0",
            b"recursive\0",
            b"1\0",
        ];

        // VDF 数据（使用字符串表索引）
        let mut vdf = Vec::new();
        // section "ufs" (index 0)
        vdf.push(0x00);
        vdf.extend_from_slice(&0u32.to_le_bytes()); // key index 0
        // section "savefiles" (index 1)
        vdf.push(0x00);
        vdf.extend_from_slice(&1u32.to_le_bytes()); // key index 1
        // section "0" (index 2)
        vdf.push(0x00);
        vdf.extend_from_slice(&2u32.to_le_bytes()); // key index 2
        // string "root"(3) = "0"(4)
        vdf.push(0x01);
        vdf.extend_from_slice(&3u32.to_le_bytes());
        vdf.extend_from_slice(&4u32.to_le_bytes());
        // string "path"(5) = "saves/"(6)
        vdf.push(0x01);
        vdf.extend_from_slice(&5u32.to_le_bytes());
        vdf.extend_from_slice(&6u32.to_le_bytes());
        // string "pattern"(7) = "*.dat"(8)
        vdf.push(0x01);
        vdf.extend_from_slice(&7u32.to_le_bytes());
        vdf.extend_from_slice(&8u32.to_le_bytes());
        // string "recursive"(9) = "1"(10)
        vdf.push(0x01);
        vdf.extend_from_slice(&9u32.to_le_bytes());
        vdf.extend_from_slice(&10u32.to_le_bytes());
        // 结束标记
        vdf.push(0x08); // end "0"
        vdf.push(0x08); // end "savefiles"
        vdf.push(0x08); // end "ufs"
        vdf.push(0x08); // end top-level

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V40);
        builder.add_app(1234567, &vdf);
        builder.finish_apps();

        // 添加字符串表
        builder.append_raw(&(strings.len() as u32).to_le_bytes()); // string count
        for s in strings {
            builder.append_raw(s);
        }

        let data = parse_appinfo_vdf_binary(builder.build(), 1234567).unwrap();

        assert_eq!(data.app_id, 1234567);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 1);
        assert_eq!(data.savefiles[0].root, 0);
        assert_eq!(data.savefiles[0].path, "saves/");
        assert_eq!(data.savefiles[0].pattern, "*.dat");
        assert!(data.savefiles[0].recursive);
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v40_not_found() {
        // v40 格式，目标 App 不存在
        let empty_vdf = vec![0x08u8];

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V40);
        builder.add_app(111, &empty_vdf);
        builder.finish_apps();

        // 空字符串表
        builder.append_raw(&0u32.to_le_bytes());

        let data = parse_appinfo_vdf_binary(builder.build(), 999).unwrap();

        assert_eq!(data.app_id, 999);
        assert!(!data.cloud_enabled);
        assert!(data.savefiles.is_empty());
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_unknown_magic() {
        let mut builder = AppInfoBinaryBuilder::new(0x12345678);
        builder.finish_apps();

        let result = parse_appinfo_vdf_binary(builder.build(), 1234567);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("未知的 appinfo.vdf 版本"));
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_too_small() {
        let data = [0u8; 4]; // 只有 4 字节
        let result = parse_appinfo_vdf_binary(&data, 1234567);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("文件过小"));
    }

    #[test]
    fn test_parse_appinfo_vdf_binary_v29_int32_values() {
        // 测试 Int32 类型的值（如 recursive 用 int32 而非 string）
        let mut vdf = Vec::new();
        vdf.push(0x00); // section "ufs"
        vdf.extend_from_slice(b"ufs\0");
        vdf.push(0x00); // section "savefiles"
        vdf.extend_from_slice(b"savefiles\0");
        vdf.push(0x00); // section "0"
        vdf.extend_from_slice(b"0\0");
        vdf.push(0x01); // string "root" = "0"
        vdf.extend_from_slice(b"root\0");
        vdf.extend_from_slice(b"0\0");
        vdf.push(0x01); // string "path" = "saves/"
        vdf.extend_from_slice(b"path\0");
        vdf.extend_from_slice(b"saves/\0");
        vdf.push(0x01); // string "pattern" = "*.sav"
        vdf.extend_from_slice(b"pattern\0");
        vdf.extend_from_slice(b"*.sav\0");
        vdf.push(0x02); // int32 "recursive" = 1
        vdf.extend_from_slice(b"recursive\0");
        vdf.extend_from_slice(&1u32.to_le_bytes());
        vdf.push(0x02); // int32 "root" = 0 (覆盖前面的 string root，但 HashMap 只保留最后一个)
        // 注意：这里其实会覆盖，但因为我们已经有一个 "root" string，HashMap 会保留后者
        // 实际上不会覆盖因为 key 相同，HashMap.insert 会替换
        // 所以这里不添加重复的 root，而是添加 platforms
        vdf.pop(); // 移除最后一个 0x02 的 root 数据
        // 改为添加一个 int32 "platforms" = 1
        vdf.push(0x02); // int32
        vdf.extend_from_slice(b"platforms\0");
        vdf.extend_from_slice(&1u32.to_le_bytes());
        vdf.push(0x08); // end "0"
        vdf.push(0x08); // end "savefiles"
        vdf.push(0x08); // end "ufs"
        vdf.push(0x08); // end top-level

        let mut builder = AppInfoBinaryBuilder::new(APPINFO_MAGIC_V29);
        builder.add_app(1234567, &vdf);
        builder.finish_apps();

        let data = parse_appinfo_vdf_binary(builder.build(), 1234567).unwrap();

        assert_eq!(data.app_id, 1234567);
        assert!(data.cloud_enabled);
        assert_eq!(data.savefiles.len(), 1);
        assert_eq!(data.savefiles[0].path, "saves/");
        assert_eq!(data.savefiles[0].pattern, "*.sav");
    }
}
