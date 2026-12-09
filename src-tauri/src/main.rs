// Hide the console window for release builds on Windows. Debug builds keep it
// so `tauri dev` still shows logs and panics.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    ai_resume_studio::run().expect("failed to run AI Resume Studio");
}
