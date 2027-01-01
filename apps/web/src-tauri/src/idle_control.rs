use crate::steam_process::is_steam_running;

/// 启动指定 AppID 的游戏挂卡。
///
/// 调用前会检测 Steam 客户端是否运行，未运行则返回明确错误。
/// 实际通过 `steam://run/{appid}` 协议调起 Steam 客户端。
pub async fn start_game(appid: u32) -> Result<(), String> {
    if !is_steam_running() {
        return Err("Steam 客户端未运行，请先启动并登录 Steam 后再挂卡".into());
    }
    let url = format!("steam://run/{}", appid);
    open_url(&url).await
}

/// 停止指定 AppID 的游戏挂卡。
///
/// 通过 `steam://stop/{appid}` 协议通知 Steam 客户端停止运行该游戏。
pub async fn stop_game(appid: u32) -> Result<(), String> {
    let url = format!("steam://stop/{}", appid);
    open_url(&url).await
}

/// 调起 URL 协议，使用 `open` crate 的 detached 接口。
///
/// `open::that_detached` 本身不会阻塞当前线程，因此可直接在异步命令中调用。
async fn open_url(url: &str) -> Result<(), String> {
    open::that_detached(url).map_err(|e| format!("调起 Steam 协议失败: {}", e))
}
