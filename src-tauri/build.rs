fn main() {
    // The icons go into the Windows exe and the window at build time; without this a new icon
    // only shows after a clean build.
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
