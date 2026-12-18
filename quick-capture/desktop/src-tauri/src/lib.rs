use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, Manager,
};

fn setup_tray(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(app, "show", "显示速记", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &settings, &quit])?;
    let icon = Image::from_bytes(include_bytes!("../icons/icon.png"))?;

    TrayIconBuilder::with_id("quick-capture")
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("capture") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                if let Some(window) = app.get_webview_window("capture") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "settings" => {
                if let Some(window) = app.get_webview_window("settings") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

/// 在 Rust 侧发送 MCP HTTP 请求，避免 webview fetch 的 Origin 头被服务端 403 拒绝。
/// 返回 JSON 字符串：{ status, ok, headers, body }。
#[tauri::command]
async fn mcp_http_request(
    url: String,
    method: String,
    headers: std::collections::HashMap<String, String>,
    body: String,
) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .build()
        .map_err(|error| format!("创建 HTTP 客户端失败: {error}"))?;
    let verb = match method.to_uppercase().as_str() {
        "POST" => reqwest::Method::POST,
        "GET" => reqwest::Method::GET,
        "DELETE" => reqwest::Method::DELETE,
        other => return Err(format!("不支持的 HTTP 方法: {other}")),
    };
    let mut request = client.request(verb, &url);
    for (name, value) in headers {
        request = request.header(name, value);
    }
    request = request.header("User-Agent", "inkstone-quick-capture/0.1.0");
    let response = request
        .body(body)
        .send()
        .await
        .map_err(|error| format!("请求失败: {error}"))?;
    let status = response.status().as_u16();
    let mut response_headers = std::collections::HashMap::new();
    for (name, value) in response.headers() {
        if let Ok(text) = value.to_str() {
            response_headers.insert(name.to_string(), text.to_string());
        }
    }
    let text = response
        .text()
        .await
        .map_err(|error| format!("读取响应失败: {error}"))?;
    Ok(serde_json::json!({
        "status": status,
        "ok": status >= 200 && status < 300,
        "headers": response_headers,
        "body": text,
    }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None::<Vec<&str>>,
        ))
        .invoke_handler(tauri::generate_handler![mcp_http_request])
        .setup(|app| {
            setup_tray(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Inkstone Quick Capture");
}
