use rusqlite::{params, Result as SqliteResult};
use chrono::{Utc, TimeZone, NaiveDate};
use serde_json::json;
use std::collections::{HashSet, HashMap};
use super::models::*;
use super::get_db;

/// 从数据库构建快照（仅拉取 Tauri 端已有的数据：好友、游玩时长、应用列表）
pub fn build_snapshot_from_db(owner_steam_id: &str) -> SqliteResult<CareerBuilderSnapshot> {
    let conn = get_db()?;
    
    // 1. 好友
    let mut stmt = conn.prepare(
        "SELECT id, steam_id, owner_steam_id, name, avatar_full, avatar_medium, avatar_small,
         level, level_class, country, persona_state, last_logoff, profile_url, time_created,
         is_online, last_updated, static_updated
         FROM friends_cache WHERE owner_steam_id=?1"
    )?;
    let friends = stmt.query_map([owner_steam_id], |row| {
        Ok(FriendCacheRecord {
            id: row.get(0)?,
            steam_id: row.get(1)?,
            owner_steam_id: row.get(2)?,
            name: row.get(3)?,
            avatar_full: row.get(4)?,
            avatar_medium: row.get(5)?,
            avatar_small: row.get(6)?,
            level: row.get(7)?,
            level_class: row.get(8)?,
            country: row.get(9)?,
            persona_state: row.get::<_, i64>(10)? as i32,
            last_logoff: row.get(11)?,
            profile_url: row.get(12)?,
            time_created: row.get(13)?,
            is_online: row.get::<_, i64>(14)? != 0,
            last_updated: row.get(15)?,
            static_updated: row.get(16)?,
        })
    })?.collect::<SqliteResult<Vec<_>>>()?;

    // 2. 游玩时长汇总
    let mut stmt = conn.prepare(
        "SELECT id, app_id, steam_id, app_name, api_playtime, local_playtime, total_playtime,
         last_api_sync, last_local_update FROM playtime_summary WHERE steam_id=?1"
    )?;
    let playtime_summary = stmt.query_map([owner_steam_id], |row| {
        Ok(PlaytimeSummaryRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            steam_id: row.get(2)?,
            app_name: row.get(3)?,
            api_playtime: row.get(4)?,
            local_playtime: row.get(5)?,
            total_playtime: row.get(6)?,
            last_api_sync: row.get(7)?,
            last_local_update: row.get(8)?,
        })
    })?.collect::<SqliteResult<Vec<_>>>()?;

    // 3. 应用列表
    let mut stmt = conn.prepare(
        "SELECT id, app_id, name, name_localized, installed, install_dir, install_dir_path,
         app_on_disk, app_on_disk_real, is_running, app_type, developer, publisher,
         steam_release_date, is_free_app, last_updated, last_played, library_path, refresh_time
         FROM steam_app"
    )?;
    let steam_apps = stmt.query_map([], |row| {
        Ok(SteamAppRecord {
            id: row.get(0)?,
            app_id: row.get::<_, i64>(1)? as u32,
            name: row.get(2)?,
            name_localized: row.get(3)?,
            installed: row.get::<_, i64>(4)? != 0,
            install_dir: row.get(5)?,
            install_dir_path: row.get(6)?,
            app_on_disk: row.get(7)?,
            app_on_disk_real: row.get(8)?,
            is_running: row.get::<_, i64>(9)? != 0,
            app_type: row.get(10)?,
            developer: row.get(11)?,
            publisher: row.get(12)?,
            steam_release_date: row.get(13)?,
            is_free_app: row.get::<_, Option<i64>>(14)?.map(|v| v != 0),
            last_updated: row.get(15)?,
            last_played: row.get(16)?,
            library_path: row.get(17)?,
            refresh_time: row.get(18)?,
        })
    })?.collect::<SqliteResult<Vec<_>>>()?;

    Ok(CareerBuilderSnapshot {
        transactions: Vec::new(), // Web 端传入
        licenses: Vec::new(),     // Web 端传入
        friends,
        playtime_summary,
        steam_apps,
    })
}

/// 重新构建生涯事件
pub fn rebuild_career_events(snap: &CareerBuilderSnapshot) -> SqliteResult<CareerBuildResult> {
    let start_time = Utc::now();
    let mut conn = get_db()?;
    let tx = conn.transaction()?;

    let mut new_events = Vec::new();

    // 1. 从各来源生成事件
    new_events.extend(from_transactions(&snap.transactions));
    new_events.extend(from_licenses(&snap.licenses));
    new_events.extend(from_friends(&snap.friends));
    new_events.extend(from_playtime(&snap.playtime_summary));
    new_events.extend(from_local_installs(&snap.steam_apps, &snap.playtime_summary, &snap.licenses));

    // 2. 获取现有 UID
    let existing_uids: HashMap<String, i64> = tx
        .prepare("SELECT uid, last_seen_at FROM career_events")?
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)))?
        .filter_map(|r| r.ok())
        .collect();

    let now = Utc::now().timestamp();
    let mut added = 0;
    let mut updated = 0;
    let mut removed = 0;

    // 3. 增量更新
    let mut seen_uids = HashSet::new();
    for event in new_events {
        // 跳过同一批次中已处理的重复 UID
        if !seen_uids.insert(event.uid.clone()) {
            continue;
        }
        if let Some(_) = existing_uids.get(&event.uid) {
            // 已存在，尝试更新（此处简化为总是更新 payload 和 last_seen_at）
            tx.execute(
                "UPDATE career_events SET 
                 event_type=?2, event_date=?3, event_timestamp=?4, year_month=?5,
                 game_name=?6, app_id=?7, source=?8, payload=?9, last_seen_at=?10
                 WHERE uid=?1",
                params![
                    event.uid,
                    event.event_type,
                    event.event_date,
                    event.event_timestamp,
                    event.year_month,
                    event.game_name,
                    event.app_id,
                    event.source,
                    event.payload,
                    now,
                ],
            )?;
            updated += 1;
        } else {
            // 新增
            tx.execute(
                "INSERT INTO career_events (uid, event_type, event_date, event_timestamp, year_month, 
                 game_name, app_id, source, payload, computed_at, last_seen_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                params![
                    event.uid,
                    event.event_type,
                    event.event_date,
                    event.event_timestamp,
                    event.year_month,
                    event.game_name,
                    event.app_id,
                    event.source,
                    event.payload,
                    now,
                    now,
                ],
            )?;
            added += 1;
        }
    }

    // 4. 删除不再存在的事件
    for (uid, _) in existing_uids {
        if !seen_uids.contains(&uid) {
            tx.execute("DELETE FROM career_events WHERE uid=?1", params![uid])?;
            removed += 1;
        }
    }

    tx.commit()?;

    let total: u32 = conn.query_row("SELECT COUNT(*) FROM career_events", [], |row| row.get(0))?;

    Ok(CareerBuildResult {
        added,
        updated,
        removed,
        total,
        duration_ms: Utc::now().signed_duration_since(start_time).num_milliseconds() as u64,
    })
}

/// 列出生涯事件
pub fn list_events(
    limit: u32,
    offset: u32,
    event_type: Option<String>,
    year_month: Option<String>,
    search: Option<String>,
) -> SqliteResult<Vec<CareerEventRecord>> {
    let conn = get_db()?;
    let mut query = "SELECT uid, event_type, event_date, event_timestamp, year_month, 
                     game_name, app_id, source, payload, computed_at, last_seen_at 
                     FROM career_events WHERE 1=1".to_string();
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    if let Some(t) = event_type {
        query.push_str(" AND event_type = ?");
        params.push(Box::new(t));
    }
    if let Some(ym) = year_month {
        query.push_str(" AND year_month = ?");
        params.push(Box::new(ym));
    }
    if let Some(s) = search {
        query.push_str(" AND (game_name LIKE ? ESCAPE '\\' OR payload LIKE ? ESCAPE '\\')");
        let escaped: String = s.chars().flat_map(|c| match c {
            '%' => vec!['\\', '%'],
            '_' => vec!['\\', '_'],
            '\\' => vec!['\\', '\\'],
            other => vec![other],
        }).collect();
        let s_param = format!("%{}%", escaped);
        params.push(Box::new(s_param.clone()));
        params.push(Box::new(s_param));
    }

    query.push_str(" ORDER BY event_timestamp DESC, uid DESC LIMIT ? OFFSET ?");
    params.push(Box::new(limit as i64));
    params.push(Box::new(offset as i64));

    let mut stmt = conn.prepare(&query)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(params), |row| {
        Ok(CareerEventRecord {
            uid: row.get(0)?,
            event_type: row.get(1)?,
            event_date: row.get(2)?,
            event_timestamp: row.get(3)?,
            year_month: row.get(4)?,
            game_name: row.get(5)?,
            app_id: row.get(6)?,
            source: row.get(7)?,
            payload: row.get(8)?,
            computed_at: row.get(9)?,
            last_seen_at: row.get(10)?,
        })
    })?;

    rows.collect()
}

/// 计算生涯统计
pub fn compute_stats() -> SqliteResult<CareerStats> {
    let conn = get_db()?;
    
    let total: u32 = conn.query_row("SELECT COUNT(*) FROM career_events", [], |row| row.get(0))?;
    
    let mut by_type = HashMap::new();
    let mut stmt = conn.prepare("SELECT event_type, COUNT(*) FROM career_events GROUP BY event_type")?;
    let type_rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, u32>(1)?)))?;
    for row in type_rows {
        if let Ok((t, c)) = row {
            by_type.insert(t, c);
        }
    }

    let mut by_year_month = Vec::new();
    let mut stmt = conn.prepare("SELECT year_month, COUNT(*) FROM career_events GROUP BY year_month ORDER BY year_month DESC")?;
    let ym_rows = stmt.query_map([], |row| Ok(CareerStatsYearMonth { ym: row.get(0)?, count: row.get(1)? }))?;
    for row in ym_rows {
        if let Ok(ym) = row {
            by_year_month.push(ym);
        }
    }

    let first_event_date: Option<String> = conn.query_row("SELECT MIN(event_date) FROM career_events", [], |row| row.get(0)).ok();
    let last_event_date: Option<String> = conn.query_row("SELECT MAX(event_date) FROM career_events", [], |row| row.get(0)).ok();

    // 计算总金额（仅 Purchase 和 Topup，Refund 减去）
    let mut total_amount: f64 = 0.0;
    let mut stmt = conn.prepare("SELECT event_type, payload FROM career_events WHERE event_type IN ('purchase', 'topup', 'refund')")?;
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
    for row in rows {
        if let Ok((t, p)) = row {
            if let Ok(payload_json) = serde_json::from_str::<serde_json::Value>(&p) {
                if let Some(amount_str) = payload_json.get("total_amount").and_then(|v| v.as_str()) {
                    // 尝试解析金额，去掉货币符号和逗号
                    let clean_amount: String = amount_str.chars().filter(|c| c.is_digit(10) || *c == '.').collect();
                    if let Ok(amount) = clean_amount.parse::<f64>() {
                        if t == "refund" {
                            total_amount -= amount;
                        } else {
                            total_amount += amount;
                        }
                    }
                }
            }
        }
    }

    Ok(CareerStats {
        total,
        by_type,
        by_year_month,
        first_event_date,
        last_event_date,
        total_amount: if total_amount != 0.0 { Some(total_amount) } else { None },
    })
}

/// 清空所有生涯事件
pub fn clear_all() -> SqliteResult<u32> {
    let conn = get_db()?;
    let count = conn.execute("DELETE FROM career_events", [])?;
    Ok(count as u32)
}

// ─── Helper Functions ───

fn from_transactions(txs: &[TransactionRecord]) -> Vec<CareerEventRecord> {
    let mut events = Vec::new();
    for tx in txs {
        let event_type = match tx.action.as_str() {
            "退款" => CareerEventType::Refund,
            _ if tx.category == "wallet" => CareerEventType::Topup,
            _ => CareerEventType::Purchase,
        };

        let timestamp = parse_date_to_timestamp(&tx.date);
        let ym = tx.date.get(0..7).unwrap_or("").to_string();
        
        let payload = json!({
            "action": tx.action,
            "category": tx.category,
            "total": tx.total,
            "wallet_change": tx.wallet_change,
            "currency": tx.currency,
            "payments": tx.payments,
            "is_gift": tx.action == "礼物购买",
            "total_amount": tx.total, // 用于统计
        });

        events.push(CareerEventRecord {
            uid: make_tx_uid(tx),
            event_type: serde_json::to_value(&event_type).unwrap().as_str().unwrap().to_string(),
            event_date: tx.date.clone(),
            event_timestamp: timestamp,
            year_month: ym,
            game_name: Some(tx.item.clone()),
            app_id: tx.related_app_id,
            source: "transaction".to_string(),
            payload: payload.to_string(),
            computed_at: 0,
            last_seen_at: 0,
        });
    }
    events
}

fn from_licenses(licenses: &[LicenseRecord]) -> Vec<CareerEventRecord> {
    let mut events = Vec::new();
    for lic in licenses {
        let timestamp = parse_date_to_timestamp(&lic.date);
        let ym = lic.date.get(0..7).unwrap_or("").to_string();

        let payload = json!({
            "category": lic.category,
            "category_label": lic.category_label,
            "details": lic.details,
        });

        events.push(CareerEventRecord {
            uid: make_lic_uid(lic),
            event_type: "license".to_string(),
            event_date: lic.date.clone(),
            event_timestamp: timestamp,
            year_month: ym,
            game_name: Some(lic.name.clone()),
            app_id: lic.related_app_id,
            source: "license".to_string(),
            payload: payload.to_string(),
            computed_at: 0,
            last_seen_at: 0,
        });
    }
    events
}

fn from_friends(friends: &[FriendCacheRecord]) -> Vec<CareerEventRecord> {
    let mut events = Vec::new();
    for friend in friends {
        if let Some(created) = friend.time_created {
            if created == 0 { continue; }
            let dt = Utc.timestamp_opt(created, 0).single().unwrap_or_else(Utc::now);
            let date = dt.format("%Y-%m-%d").to_string();
            let ym = dt.format("%Y-%m").to_string();

            let payload = json!({
                "friend_steam_id": friend.steam_id,
                "country_code": friend.country,
                "level": friend.level,
                "persona_state": friend.persona_state,
                "avatar": friend.avatar_medium,
            });

            events.push(CareerEventRecord {
                uid: format!("friend:{}:{}", date, friend.steam_id),
                event_type: "friend".to_string(),
                event_date: date,
                event_timestamp: created,
                year_month: ym,
                game_name: Some(friend.name.clone()),
                app_id: None,
                source: "friend".to_string(),
                payload: payload.to_string(),
                computed_at: 0,
                last_seen_at: 0,
            });
        }
    }
    events
}

fn from_playtime(summaries: &[PlaytimeSummaryRecord]) -> Vec<CareerEventRecord> {
    let mut events = Vec::new();
    for s in summaries {
        if s.total_playtime <= 0 { continue; }
        
        // 简化：使用最后同步时间作为事件日期
        let dt = Utc.timestamp_opt(s.last_api_sync, 0).single().unwrap_or_else(Utc::now);
        let date = dt.format("%Y-%m-%d").to_string();
        let ym = dt.format("%Y-%m").to_string();

        let payload = json!({
            "total_playtime": s.total_playtime,
            "api_playtime": s.api_playtime,
            "local_playtime": s.local_playtime,
            "inferred": true,
        });

        events.push(CareerEventRecord {
            uid: format!("playtime:{}:{}", date, s.app_id),
            event_type: "playtime".to_string(),
            event_date: date,
            event_timestamp: s.last_api_sync,
            year_month: ym,
            game_name: s.app_name.clone(),
            app_id: Some(s.app_id),
            source: "playtime".to_string(),
            payload: payload.to_string(),
            computed_at: 0,
            last_seen_at: 0,
        });
    }
    events
}

fn from_local_installs(
    apps: &[SteamAppRecord],
    playtime: &[PlaytimeSummaryRecord],
    licenses: &[LicenseRecord]
) -> Vec<CareerEventRecord> {
    let mut events = Vec::new();
    let playtime_app_ids: HashSet<u32> = playtime.iter().map(|p| p.app_id).collect();
    let license_app_ids: HashSet<u32> = licenses.iter().filter_map(|l| l.related_app_id).collect();

    for app in apps {
        if !app.installed { continue; }
        if playtime_app_ids.contains(&app.app_id) || license_app_ids.contains(&app.app_id) { continue; }

        let last_time = app.last_played.or(app.last_updated).unwrap_or(app.refresh_time);
        if last_time == 0 { continue; }

        let dt = Utc.timestamp_opt(last_time, 0).single().unwrap_or_else(Utc::now);
        let date = dt.format("%Y-%m-%d").to_string();
        let ym = dt.format("%Y-%m").to_string();

        let payload = json!({
            "install_dir": app.install_dir,
            "size_bytes": app.app_on_disk,
            "inferred": true,
        });

        events.push(CareerEventRecord {
            uid: format!("local_install:{}:{}", date, app.app_id),
            event_type: "local_install".to_string(),
            event_date: date,
            event_timestamp: last_time,
            year_month: ym,
            game_name: app.name.clone(),
            app_id: Some(app.app_id),
            source: "local_game".to_string(),
            payload: payload.to_string(),
            computed_at: 0,
            last_seen_at: 0,
        });
    }
    events
}

/// 归一化物品名：与 TypeScript 端 normalizeItemKey 行为一致
/// - 全角转半角
/// - 移除 ®™©
/// - 移除括号内容（中英文括号）
/// - 移除空白
/// - 转小写
fn normalize_item_key(input: &str) -> String {
    let s = input.to_lowercase();
    // 移除商标符号
    let s: String = s.chars().filter(|c| *c != '®' && *c != '™' && *c != '©').collect();
    // 全角转半角（简化版：常见全角字符）
    let s: String = s.chars().map(|c| {
        let code = c as u32;
        if code >= 0xFF01 && code <= 0xFF5E {
            char::from_u32(code - 0xFEE0).unwrap_or(c)
        } else if code == 0x3000 {
            ' '
        } else {
            c
        }
    }).collect();
    // 移除括号内容（中英文括号）
    let s = remove_parentheses(&s);
    // 移除空白
    s.split_whitespace().collect::<String>()
}

/// 移除括号及其内容（支持中英文括号嵌套）
fn remove_parentheses(input: &str) -> String {
    let mut result = String::new();
    let mut depth = 0i32;
    for c in input.chars() {
        match c {
            '(' | '（' => { depth += 1; }
            ')' | '）' => { depth = (depth - 1).max(0); }
            _ if depth == 0 => { result.push(c); }
            _ => {} // 在括号内，跳过
        }
    }
    result
}

/// 归一化分类：与 TypeScript 端 normalizeCategory 行为一致
fn normalize_category(input: &str) -> String {
    let v = input.to_lowercase();
    match v.as_str() {
        "store" | "商店" | "商店购买" | "steam 商店" | "steam store" => "store".to_string(),
        "retail" | "零售" | "零售 cdk" | "cdk" => "retail".to_string(),
        "gift" | "礼物" | "礼物赠送" | "礼物购买" => "gift".to_string(),
        "free" | "免费" | "免费获取" | "免费赠送" => "free".to_string(),
        _ => v,
    }
}

/// 归一化动作：与 TypeScript 端 normalizeAction 行为一致
fn normalize_action(input: &str) -> String {
    let v = input.trim_start_matches(|c: char| c.is_ascii_digit() || c == ' ');
    if v.is_empty() { "其他".to_string() } else { v.to_string() }
}

/// 归一化金额：提取数字部分
fn normalize_amount(input: &str) -> f64 {
    let clean: String = input.chars().filter(|c| c.is_ascii_digit() || *c == '.' || *c == '-').collect();
    clean.parse::<f64>().unwrap_or(0.0)
}

/// 生成交易记录 UID：与 TypeScript 端 makeTransactionUid 格式一致
/// 格式: tx:{date}|app:{appId}|{action}|{amount} 或 tx:{date}|name:{key}|{action}|{amount}
fn make_tx_uid(tx: &TransactionRecord) -> String {
    let d = &tx.date;
    let a = normalize_action(&tx.action);
    let amt = normalize_amount(&tx.total);
    match tx.related_app_id {
        Some(id) => format!("tx:{}|app:{}|{}|{:.2}", d, id, a, amt),
        None => {
            let k = normalize_item_key(&tx.item);
            format!("tx:{}|name:{}|{}|{:.2}", d, k, a, amt)
        }
    }
}

/// 生成许可证 UID：与 TypeScript 端 makeLicenseUid 格式一致
/// 格式: lic:{date}|app:{appId}|{category} 或 lic:{date}|name:{key}|{category}
fn make_lic_uid(lic: &LicenseRecord) -> String {
    let d = &lic.date;
    let c = normalize_category(&lic.category);
    match lic.related_app_id {
        Some(id) => format!("lic:{}|app:{}|{}", d, id, c),
        None => {
            let k = normalize_item_key(&lic.name);
            format!("lic:{}|name:{}|{}", d, k, c)
        }
    }
}

fn parse_date_to_timestamp(date_str: &str) -> i64 {
    if let Ok(naive_date) = NaiveDate::parse_from_str(date_str, "%Y-%m-%d") {
        if let Some(dt) = naive_date.and_hms_opt(0, 0, 0) {
            return Utc.from_utc_datetime(&dt).timestamp();
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_item_key() {
        assert_eq!(normalize_item_key("Counter-Strike 2"), "counter-strike2");
        assert_eq!(normalize_item_key("DARK SOULS III"), "darksoulsiii");
        assert_eq!(normalize_item_key("Hades™"), "hades");
        // 括号内容应被移除（与 TypeScript normalizeItemKey 一致）
        assert_eq!(normalize_item_key("DARK SOULS III (Deluxe)"), "darksoulsiii");
        assert_eq!(normalize_item_key("Hollow Knight（空洞骑士）"), "hollowknight");
    }

    #[test]
    fn test_make_tx_uid() {
        let tx = TransactionRecord {
            id: None,
            uid: String::new(),
            date: "2023-04-15".to_string(),
            item: "Counter-Strike 2".to_string(),
            action: "购买".to_string(),
            category: "store".to_string(),
            total: "¥32.80".to_string(),
            wallet_change: String::new(),
            payments: vec![],
            split_info: None,
            currency: None,
            related_app_id: Some(730),
            match_type: None,
            updated_at: 0,
            source: String::new(),
        };
        let uid = make_tx_uid(&tx);
        assert_eq!(uid, "tx:2023-04-15|app:730|购买|32.80");
    }

    #[test]
    fn test_make_lic_uid() {
        let lic = LicenseRecord {
            id: None,
            uid: String::new(),
            date: "2023-06-01".to_string(),
            name: "Portal 2".to_string(),
            category: "store".to_string(),
            category_label: String::new(),
            details: String::new(),
            related_app_id: Some(620),
            match_type: None,
            updated_at: 0,
            source: String::new(),
        };
        let uid = make_lic_uid(&lic);
        assert_eq!(uid, "lic:2023-06-01|app:620|store");
    }

    #[test]
    fn test_parse_date_to_timestamp() {
        let ts = parse_date_to_timestamp("2023-04-15");
        assert!(ts > 0);
        let ts2 = parse_date_to_timestamp("invalid");
        assert_eq!(ts2, 0);
    }
}
