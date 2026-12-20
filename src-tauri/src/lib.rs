mod accounts;
mod bots;
mod claude;
mod clone;
mod codex;
mod events;
mod far;
mod files;
mod git;
mod images;
mod jobs;
mod place;
mod programs;
mod remote;
mod service;
mod service_client;
mod share;
mod updates;
mod validate;
mod voice;

/// Runs the background service instead of the window, when started with `--service <dir>`.
pub fn run_service(dir: std::path::PathBuf, build: Option<String>) -> Result<(), String> {
    service::main(dir, build)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_permission_request(voice::permission)
        .setup(|app| {
            voice::enable_microphone(app);
            updates::register(app);
            service_client::attach(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            service_client::agent_run,
            service_client::agent_watch,
            service_client::stop_job,
            codex::codex_models,
            claude::claude_models,
            codex::codex_skills,
            claude::claude_commands,
            accounts::accounts,
            accounts::machine_check,
            clone::github_repos,
            clone::git_clone,
            git::git_info,
            git::git_prepare,
            git::git_checkpoint,
            git::git_scrap,
            git::git_changed,
            git::git_file_diff,
            git::scratch_dir,
            bots::bot_home,
            remote::ssh_hosts,
            remote::remote_dirs,
            files::send_files,
            files::save_paste,
            files::download_file,
            images::image_preview,
            share::open_share,
            share::save_card,
            updates::update_check,
            updates::update_install
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
