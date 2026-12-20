// Keeps a console window from opening next to the app on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The same program is the background service that runs the orders (see service.rs).
    let mut args = std::env::args_os().skip(1);
    if args.next().is_some_and(|a| a == "--service") {
        let Some(dir) = args.next() else {
            eprintln!("--service needs the data folder");
            std::process::exit(2);
        };
        let build = match (args.next(), args.next()) {
            (Some(flag), Some(id)) if flag == "--build" => Some(id.to_string_lossy().into_owned()),
            _ => None,
        };
        if let Err(e) = sweatshop_lib::run_service(dir.into(), build) {
            eprintln!("{e}");
            std::process::exit(1);
        }
        return;
    }
    sweatshop_lib::run()
}
