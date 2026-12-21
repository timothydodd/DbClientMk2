//! Self-update from Drydock (https://registry.dodd.rocks). Only the macOS build published to
//! Drydock has it: cargo feature `drydock-updates`, built with `--config src-tauri/tauri.drydock.conf.json`
//! (endpoint + public key). Every other build (dev, GitHub releases, Windows) compiles it out.

use tauri::AppHandle;

/// Whether this build can update itself, so the UI only offers "Check for Updates" when it can.
#[tauri::command]
pub fn updates_enabled() -> bool {
    cfg!(feature = "drydock-updates")
}

/// Looks for a newer release; if there is one, asks, then downloads, installs and relaunches.
/// `quiet` (the check at launch) says nothing when the app is current or Drydock can't be reached.
#[tauri::command]
pub async fn check_for_updates(app: AppHandle, quiet: bool) -> Result<(), String> {
    #[cfg(feature = "drydock-updates")]
    return imp::check(app, quiet).await;
    #[cfg(not(feature = "drydock-updates"))]
    {
        let _ = (app, quiet);
        Ok(())
    }
}

/// Registers the updater plugin and checks once at launch. Does nothing without the feature.
pub fn init<R: tauri::Runtime>(builder: tauri::Builder<R>) -> tauri::Builder<R> {
    #[cfg(feature = "drydock-updates")]
    return builder.plugin(tauri_plugin_updater::Builder::new().build());
    #[cfg(not(feature = "drydock-updates"))]
    builder
}

/// Starts the quiet check at launch (call from `setup`).
pub fn check_at_launch(app: &AppHandle) {
    #[cfg(feature = "drydock-updates")]
    {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = imp::check(app, true).await;
        });
    }
    #[cfg(not(feature = "drydock-updates"))]
    let _ = app;
}

#[cfg(feature = "drydock-updates")]
mod imp {
    use tauri::AppHandle;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    use tauri_plugin_updater::UpdaterExt;

    async fn ask(app: &AppHandle, title: &str, text: String, buttons: MessageDialogButtons, kind: MessageDialogKind) -> bool {
        let (tx, rx) = tokio::sync::oneshot::channel();
        app.dialog().message(text).title(title).kind(kind).buttons(buttons).show(move |ok| {
            let _ = tx.send(ok);
        });
        rx.await.unwrap_or(false)
    }

    async fn tell(app: &AppHandle, text: String, kind: MessageDialogKind) {
        ask(app, "Software Update", text, MessageDialogButtons::Ok, kind).await;
    }

    pub async fn check(app: AppHandle, quiet: bool) -> Result<(), String> {
        let name = app.package_info().name.clone();
        let found = match app.updater().map_err(|e| e.to_string())?.check().await {
            Ok(found) => found,
            Err(e) => {
                if !quiet {
                    tell(&app, format!("Couldn't check for updates:\n{e}"), MessageDialogKind::Error).await;
                }
                return Err(e.to_string());
            }
        };
        let Some(update) = found else {
            if !quiet {
                let current = app.package_info().version.to_string();
                tell(&app, format!("{name} {current} is the latest version."), MessageDialogKind::Info).await;
            }
            return Ok(());
        };

        let notes = update.body.as_deref().map(str::trim).filter(|n| !n.is_empty()).map(|n| format!("\n\n{n}")).unwrap_or_default();
        let text = format!("{name} {} is available (you have {}).{notes}", update.version, update.current_version);
        let buttons = MessageDialogButtons::OkCancelCustom("Install and Relaunch".into(), "Later".into());
        if !ask(&app, "Update Available", text, buttons, MessageDialogKind::Info).await {
            return Ok(());
        }

        if let Err(e) = update.download_and_install(|_, _| {}, || {}).await {
            tell(&app, format!("The update couldn't be installed:\n{e}"), MessageDialogKind::Error).await;
            return Err(e.to_string());
        }
        app.restart();
    }
}
