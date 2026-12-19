mod accounts;
mod bots;
mod claude;
mod clone;
mod codex;
mod events;
mod files;
mod git;
mod images;
mod jobs;
mod place;
mod programs;
mod remote;
mod updates;
mod validate;
mod voice;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_permission_request(voice::permission)
        .setup(|app| {
            voice::enable_microphone(app);
            updates::register(app);
            Ok(())
        })
        .manage(jobs::Jobs::default())
        .invoke_handler(tauri::generate_handler![
            claude::claude_run,
            codex::codex_run,
            codex::codex_models,
            codex::codex_skills,
            claude::claude_commands,
            jobs::stop_job,
            accounts::accounts,
            accounts::machine_check,
            clone::github_repos,
            clone::git_clone,
            git::git_info,
            git::git_prepare,
            git::git_checkpoint,
            git::git_scrap,
            git::git_changed,
            git::scratch_dir,
            bots::bot_home,
            remote::ssh_hosts,
            remote::remote_dirs,
            files::send_files,
            files::save_paste,
            files::download_file,
            images::image_preview,
            updates::update_check,
            updates::update_install
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
