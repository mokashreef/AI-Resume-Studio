mod commands;
mod db;

use std::sync::Mutex;

use tauri::Manager;

pub struct DbState {
  pub connection: Mutex<rusqlite::Connection>,
}

pub fn run() -> tauri::Result<()> {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .setup(|app| {
      let directory = app
        .path()
        .app_data_dir()
        .map_err(|error| -> Box<dyn std::error::Error> {
          format!("Could not resolve the application data directory: {error}").into()
        })?;
      let connection = db::open_connection(&directory)
        .map_err(|error| -> Box<dyn std::error::Error> { error.into() })?;
      app.manage(DbState {
        connection: Mutex::new(connection),
      });
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      commands::db_select,
      commands::db_execute,
      commands::db_batch,
      commands::secret_set,
      commands::secret_get,
      commands::secret_delete,
      commands::write_export_file,
      commands::app_version
    ])
    .run(tauri::generate_context!())
}
