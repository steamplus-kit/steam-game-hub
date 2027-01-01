use serde::{Deserialize, Serialize};
use serde_json::Value;

const DEFAULT_TOTAL_CARDS: usize = 5;
const MINUTES_PER_CARD: u64 = 30;
const STALL_THRESHOLD: usize = 2;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardProgress {
    pub appid: u32,
    pub name: Option<String>,
    pub badge_level: usize,
    pub cards_dropped: usize,
    pub cards_remaining: usize,
    pub total_cards: usize,
    pub estimated_time_remaining: u64,
    pub is_completed: bool,
    pub is_stalled: bool,
    pub progress: u8,
    #[serde(skip)]
    pub no_change_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProgressSnapshot {
    pub cards_dropped: usize,
    pub no_change_count: usize,
}

fn as_usize(value: Option<&Value>) -> Option<usize> {
    value
        .and_then(Value::as_u64)
        .and_then(|number| usize::try_from(number).ok())
}

fn as_u32(value: Option<&Value>) -> Option<u32> {
    value
        .and_then(Value::as_u64)
        .and_then(|number| u32::try_from(number).ok())
}

fn badge_appid(badge: &Value) -> Option<u32> {
    as_u32(badge.get("appid"))
        .or_else(|| as_u32(badge.get("app_id")))
        .or_else(|| as_u32(badge.get("appId")))
}

fn badge_name(badge: &Value) -> Option<String> {
    badge
        .get("name")
        .or_else(|| badge.get("game_name"))
        .or_else(|| badge.get("gameName"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
}

fn response_badges(response: &Value) -> &[Value] {
    response
        .get("response")
        .and_then(|value| value.get("badges"))
        .or_else(|| response.get("badges"))
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

pub fn infer_progress(
    badges_response: &Value,
    appid: u32,
    previous: Option<ProgressSnapshot>,
) -> CardProgress {
    let badge = response_badges(badges_response)
        .iter()
        .find(|badge| badge_appid(badge) == Some(appid));

    let badge_level = badge
        .and_then(|item| as_usize(item.get("level")))
        .unwrap_or_default();
    let explicit_drops = badge
        .and_then(|item| as_usize(item.get("drops")))
        .or_else(|| badge.and_then(|item| as_usize(item.get("cards_remaining"))))
        .or_else(|| badge.and_then(|item| as_usize(item.get("cardsRemaining"))));

    let cards_dropped = badge
        .and_then(|item| as_usize(item.get("cards_dropped")))
        .or_else(|| badge.and_then(|item| as_usize(item.get("cardsDropped"))))
        .unwrap_or_else(|| badge_level.saturating_mul(DEFAULT_TOTAL_CARDS));

    let cards_remaining = explicit_drops.unwrap_or_default();
    let total_cards = badge
        .and_then(|item| as_usize(item.get("total_cards")))
        .or_else(|| badge.and_then(|item| as_usize(item.get("totalCards"))))
        .unwrap_or_else(|| (cards_dropped + cards_remaining).max(DEFAULT_TOTAL_CARDS));

    let no_change_count = match previous {
        Some(snapshot) if snapshot.cards_dropped == cards_dropped => {
            snapshot.no_change_count.saturating_add(1)
        }
        _ => 0,
    };

    let is_completed = explicit_drops == Some(0) && badge.is_some();
    let is_stalled = no_change_count >= STALL_THRESHOLD;
    let progress = cards_dropped
        .min(total_cards)
        .saturating_mul(100)
        .checked_div(total_cards)
        .unwrap_or_default() as u8;

    CardProgress {
        appid,
        name: badge.and_then(badge_name),
        badge_level,
        cards_dropped,
        cards_remaining,
        total_cards,
        estimated_time_remaining: (cards_remaining as u64).saturating_mul(MINUTES_PER_CARD),
        is_completed,
        is_stalled,
        progress,
        no_change_count,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{infer_progress, ProgressSnapshot};

    #[test]
    fn infers_progress_from_matching_badge() {
        let response = json!({
            "response": {
                "badges": [
                    { "appid": 10, "level": 1, "drops": 2, "name": "Other" },
                    { "appid": 20, "level": 2, "drops": 1, "name": "Target" }
                ]
            }
        });

        let progress = infer_progress(&response, 20, None);

        assert_eq!(progress.appid, 20);
        assert_eq!(progress.name.as_deref(), Some("Target"));
        assert_eq!(progress.badge_level, 2);
        assert_eq!(progress.cards_dropped, 10);
        assert_eq!(progress.cards_remaining, 1);
        assert_eq!(progress.no_change_count, 0);
        assert!(!progress.is_completed);
    }

    #[test]
    fn marks_completed_when_explicit_drops_reach_zero() {
        let response =
            json!({ "response": { "badges": [{ "appid": 30, "level": 1, "drops": 0 }] } });
        let progress = infer_progress(&response, 30, None);

        assert!(progress.is_completed);
        assert_eq!(progress.estimated_time_remaining, 0);
    }

    #[test]
    fn marks_stalled_after_two_unchanged_snapshots() {
        let response = json!({ "response": { "badges": [{ "appid": 40, "cardsDropped": 3, "cardsRemaining": 2 }] } });
        let previous = ProgressSnapshot {
            cards_dropped: 3,
            no_change_count: 1,
        };

        let progress = infer_progress(&response, 40, Some(previous));

        assert!(progress.is_stalled);
    }
}
