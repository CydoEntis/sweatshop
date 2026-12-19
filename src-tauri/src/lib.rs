mod claude;
mod events;
mod jobs;
mod key;
mod openai;
mod validate;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(jobs::Jobs::default())
        .manage(openai::http_client())
        .invoke_handler(tauri::generate_handler![
            claude::claude_run,
            openai::chat_stream,
            openai::list_models,
            key::key_status,
            key::save_key,
            key::clear_key,
            jobs::stop_job,
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
