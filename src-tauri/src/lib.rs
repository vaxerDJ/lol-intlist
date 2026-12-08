pub mod lcu;

use lcu::{
    resolve_riot_id_via_lcu, spawn_lcu_watcher, start_matchmaking_via_lcu, LcuSnapshot,
    ResolvedRiotAccount, SharedLcuState,
};
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tokio::sync::RwLock;

pub struct OverlayPayloadState(pub Arc<RwLock<Value>>);

fn show_and_focus_main(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let is_vis = win.is_visible().unwrap_or(false);
        let is_min = win.is_minimized().unwrap_or(false);
        if is_vis && !is_min {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

#[tauri::command]
async fn get_lcu_snapshot(state: State<'_, Arc<SharedLcuState>>) -> Result<LcuSnapshot, String> {
    Ok(state.snapshot.read().await.clone())
}

#[tauri::command]
async fn lookup_riot_id(
    state: State<'_, Arc<SharedLcuState>>,
    game_name: String,
    tag_line: String,
) -> Result<ResolvedRiotAccount, String> {
    resolve_riot_id_via_lcu(&state, &game_name, &tag_line).await
}

/// Bezpieczny, tylko-do-odczytu dostęp do lokalnego API klienta LoL (rangi, profile, historia meczów).
#[tauri::command]
async fn lcu_get(state: State<'_, Arc<SharedLcuState>>, path: String) -> Result<Value, String> {
    if !path.starts_with("/lol-") || path.contains("..") {
        return Err("Niedozwolona ścieżka LCU.".to_string());
    }
    let creds = state
        .credentials
        .read()
        .await
        .clone()
        .ok_or_else(|| "Klient League of Legends nie jest uruchomiony.".to_string())?;

    lcu::lcu_get_json_detailed(&state.http_lcu, creds.lcu_port, &creds.lcu_token, &path).await
}

#[tauri::command]
async fn start_lcu_matchmaking(
    state: State<'_, Arc<SharedLcuState>>,
    queue_id: Option<i32>,
) -> Result<String, String> {
    start_matchmaking_via_lcu(&state, queue_id).await
}

#[tauri::command]
async fn show_alert_overlay(
    app: AppHandle,
    overlay_state: State<'_, OverlayPayloadState>,
    payload: Value,
) -> Result<(), String> {
    *overlay_state.0.write().await = payload.clone();
    let _ = app.emit("overlay-alert", &payload);

    if let Some(overlay) = app.get_webview_window("overlay") {
        // Pozycjonuj w prawym górnym rogu głównego ekranu jeśli znamy rozmiar monitora
        if let Ok(Some(monitor)) = overlay.primary_monitor() {
            let screen_w = monitor.size().width as i32;
            let win_w = overlay.outer_size().map(|s| s.width as i32).unwrap_or(440);
            let target_x = (screen_w - win_w - 28).max(16);
            let _ = overlay.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                x: target_x,
                y: 28,
            }));
        }
        let _ = overlay.show();
    }
    Ok(())
}

#[tauri::command]
async fn hide_alert_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
    }
    Ok(())
}

#[tauri::command]
async fn get_overlay_payload(
    overlay_state: State<'_, OverlayPayloadState>,
) -> Result<Value, String> {
    Ok(overlay_state.0.read().await.clone())
}

#[tauri::command]
fn open_main_window(app: AppHandle) -> Result<(), String> {
    show_and_focus_main(&app);
    Ok(())
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
async fn send_discord_webhook(webhook_url: String, payload: Value) -> Result<(), String> {
    let trimmed = webhook_url.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    if !trimmed.starts_with("https://discord.com/api/webhooks/")
        && !trimmed.starts_with("https://discordapp.com/api/webhooks/")
    {
        return Err("Nieprawidłowy adres URL Discord Webhooka.".to_string());
    }

    let client = reqwest::Client::new();
    let res = client
        .post(trimmed)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Błąd sieci Webhooka: {}", e))?;

    if !res.status().is_success() {
        return Err(format!("Discord zwrócił status HTTP {}", res.status()));
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared_lcu = Arc::new(SharedLcuState::new());
    let overlay_payload = OverlayPayloadState(Arc::new(RwLock::new(json!(null))));

    let lcu_for_setup = shared_lcu.clone();

    tauri::Builder::default()
        .manage(shared_lcu)
        .manage(overlay_payload)
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        toggle_main_window(app);
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(move |app| {
            // 1. Globalny skrót Alt+I (szybkie wywołanie/schowanie okna)
            #[cfg(desktop)]
            {
                let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::KeyI);
                let _ = app.global_shortcut().register(shortcut);
            }

            // 2. Ikona i menu w zasobniku systemowym (System Tray)
            let open_item =
                MenuItem::with_id(app, "open", "Otwórz Squad Hub (Alt+I)", true, None::<&str>)?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Zamknij", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .tooltip("Squad Hub (Alt+I)")
                .menu(&tray_menu)
                .show_menu_on_left_click(false);

            if let Some(default_icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(default_icon.clone());
            }

            let _tray = tray_builder
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_focus_main(tray.app_handle());
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => show_and_focus_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // 3. Uruchom asynchroniczny wątek monitorujący klienta LoL (LCU + Riot Client API)
            spawn_lcu_watcher(app.handle().clone(), lcu_for_setup.clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_lcu_snapshot,
            lookup_riot_id,
            lcu_get,
            start_lcu_matchmaking,
            show_alert_overlay,
            hide_alert_overlay,
            get_overlay_payload,
            open_main_window,
            hide_to_tray,
            quit_app,
            send_discord_webhook
        ])
        .run(tauri::generate_context!())
        .expect("Błąd uruchamiania Squad Hub");
}
