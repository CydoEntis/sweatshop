mod claude;
mod codex;
mod events;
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
            jobs::stop_job
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
