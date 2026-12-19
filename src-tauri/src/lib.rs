mod accounts;
mod claude;
mod clone;
mod codex;
mod events;
mod git;
mod images;
mod jobs;
mod programs;
mod validate;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(jobs::Jobs::default())
        .invoke_handler(tauri::generate_handler![
            claude::claude_run,
            codex::codex_run,
            codex::codex_models,
            jobs::stop_job,
            accounts::accounts,
            accounts::machine_check,
            clone::github_repos,
            clone::git_clone,
            git::git_info,
            git::git_prepare,
            git::git_checkpoint,
            git::git_scrap,
            git::scratch_dir,
            images::image_preview
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
