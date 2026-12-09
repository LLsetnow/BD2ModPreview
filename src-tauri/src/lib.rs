mod commands;
#[cfg(windows)]
mod ipc;
#[cfg(target_os = "macos")]
mod local_mods;
mod download;
mod dating_audio;
mod game_backgrounds;
mod asset_library;
#[cfg(windows)]
mod modder;
mod errors;
mod types;
mod utils;

use tauri::Manager;

pub use commands::*;
pub use types::*;

#[cfg(windows)]
fn attach_to_parent_console() {
    use windows::Win32::System::Console::{AttachConsole, ATTACH_PARENT_PROCESS};
    unsafe {
        let _ = AttachConsole(ATTACH_PARENT_PROCESS);
    }
}

#[cfg(windows)]
fn free_console() {
    use windows::Win32::System::Console::FreeConsole;
    unsafe {
        let _ = FreeConsole();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    let args: Vec<String> = std::env::args().collect();

    if args.len() > 1 {
        if let Some("--version") = args.get(1).map(|s| s.as_str()) {
            #[cfg(windows)]
            {
                attach_to_parent_console();
            }

            println!("\n{}", context.package_info().version);

            #[cfg(windows)]
            {
                free_console();
            }

            std::process::exit(0);
        }
    }

    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.manage(ipc::ManagerConnection::default());
    #[cfg(target_os = "macos")]
    let builder = builder.manage(local_mods::LocalMods::default());

    builder
        .manage(asset_library::AssetLibrary::default())
        .register_asynchronous_uri_scheme_protocol("bd2library", |context, request, responder| {
            let root = context.app_handle().state::<asset_library::AssetLibrary>().selection();
            let path = request.uri().path().to_string();
            tauri::async_runtime::spawn(async move {
                responder.respond(asset_library::serve(root, path).await);
            });
        })
        .setup(|_app| {
            #[cfg(windows)]
            if let Some(window) = _app.get_webview_window("main") {
                window.with_webview(|webview| {
                    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
                    use windows_core::Interface;

                    let result = (|| -> windows_core::Result<()> {
                        unsafe {
                            let settings = webview.controller().CoreWebView2()?.Settings()?;
                            settings.cast::<ICoreWebView2Settings3>()?
                                .SetAreBrowserAcceleratorKeysEnabled(false)?;
                        }
                        Ok(())
                    })();
                    if let Err(error) = result {
                        eprintln!("Failed to disable browser shortcuts: {error}");
                    }
                })?;
            }
            Ok(())
        })
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_cli::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            #[cfg(windows)]
            ipc::connect_to_bd2mm,
            #[cfg(windows)]
            ipc::enable_mod_on_bd2mm,
            dating_audio::get_dating_audio,
            asset_library::set_asset_library_root,
            #[cfg(windows)]
            modder::is_modder_available,
            #[cfg(windows)]
            modder::open_in_modder,
            game_backgrounds::get_game_background,
            game_backgrounds::has_game_backgrounds,
            get_user_locale,
            get_spine_assets,
            #[cfg(target_os = "macos")]
            local_mods::prepare_local_mod,
            get_mod_backgrounds,
            download_missing_skeleton,
            list_audio_files,
            read_audio_file
        ])
        .run(context)
        .expect("error while running tauri application");
}
