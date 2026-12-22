mod accounts;
mod agents;
mod bots;
mod disk;
mod factory;
#[cfg(target_os = "linux")]
mod linux_gpu;
mod problems;
mod projects;
mod remote;
mod saves;
mod secrets;
mod service;
mod share;
mod updates;
mod validate;
mod voice;
mod window_chrome;

/// Runs the background service instead of the window, when started with `--service <dir>`.
pub fn run_service(dir: std::path::PathBuf, build: Option<String>) -> Result<(), String> {
    service::main(dir, build)
}

pub fn run() {
    #[cfg(target_os = "linux")]
    linux_gpu::prefer_gpu_drawing();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_permission_request(voice::permission)
        .setup(|app| {
            voice::enable_microphone(app);
            updates::register(app);
            service::client::attach(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            service::client::agent_run,
            service::client::agent_watch,
            service::client::stop_job,
            service::client::stop_helper,
            service::client::say_to_foreman,
            service::client::factory_act,
            factory::window::factory_floor,
            factory::window::factory_file,
            factory::window::factory_setup,
            factory::window::factory_remove,
            factory::window::factory_suggest,
            factory::window::factory_tracker_check,
            factory::window::factory_parse,
            factory::window::factory_line,
            factory::window::factory_line_save,
            factory::window::tracker_tickets,
            factory::window::tracker_open_count,
            factory::window::tracker_ticket_text,
            factory::window::tracker_linear_teams,
            factory::window::tracker_plane_projects,
            factory::window::factory_tickets_try,
            factory::window::factory_repo_web,
            factory::window::factory_ticket_labels,
            projects::pulls::pull_requests,
            projects::pulls::pull_detail,
            projects::pulls::github_account,
            agents::sandbox::sandbox_support,
            agents::container::container_status,
            agents::container::container_build,
            saves::saves_load,
            saves::saves_write,
            saves::saves_clear,
            factory::window::tracker_keys,
            factory::window::tracker_key_save,
            factory::window::tracker_key_remove,
            agents::codex::codex_models,
            agents::claude::claude_models,
            agents::codex::codex_skills,
            agents::claude::claude_commands,
            accounts::accounts,
            accounts::machine_check,
            projects::clone::github_repos,
            projects::clone::git_clone,
            projects::git::git_info,
            projects::git::git_prepare,
            projects::git::git_checkpoint,
            projects::git::git_scrap,
            projects::git::git_changed,
            projects::git::git_file_diff,
            projects::git::scratch_dir,
            bots::bot_home,
            remote::ssh_hosts,
            remote::remote_dirs,
            projects::files::send_files,
            projects::files::save_paste,
            projects::files::paste_clipboard_picture,
            projects::files::download_file,
            agents::images::image_preview,
            share::open_share,
            share::open_web,
            share::save_card,
            updates::update_check,
            updates::update_install,
            problems::log_problem,
            problems::read_logs,
            window_chrome::desktop_draws_title_bar
        ])
        .run(tauri::generate_context!())
        .expect("Sweatshop failed to start its window");
}
