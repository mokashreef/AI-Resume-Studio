use super::db::{self, CommandStatement};
use super::DbState;
use std::fs;
use tauri::State;

const KEYRING_SERVICE: &str = "ai-resume-studio";

#[tauri::command]
pub async fn db_select(
  state: State<'_, DbState>,
  sql: String,
  params: Vec<serde_json::Value>,
) -> Result<Vec<serde_json::Value>, String> {
  let connection = state
    .connection
    .lock()
    .map_err(|_| "Could not lock the local database.".to_string())?;
  db::select_all(&connection, &sql, &params)
}

#[tauri::command]
pub async fn db_execute(
  state: State<'_, DbState>,
  sql: String,
  params: Vec<serde_json::Value>,
) -> Result<i64, String> {
  let connection = state
    .connection
    .lock()
    .map_err(|_| "Could not lock the local database.".to_string())?;
  db::execute(&connection, &sql, &params)
}

#[tauri::command]
pub async fn db_batch(
  state: State<'_, DbState>,
  statements: Vec<CommandStatement>,
) -> Result<(), String> {
  let connection = state
    .connection
    .lock()
    .map_err(|_| "Could not lock the local database.".to_string())?;
  db::batch(&connection, &statements)
}

#[tauri::command]
pub async fn secret_set(key: String, secret: String) -> Result<(), String> {
  let entry = keyring::Entry::new(KEYRING_SERVICE, &key)
    .map_err(|error| format!("Could not open the credential store: {error}"))?;
  entry
    .set_password(&secret)
    .map_err(|error| format!("Could not store the secret: {error}"))
}

#[tauri::command]
pub async fn secret_get(key: String) -> Result<Option<String>, String> {
  let entry = keyring::Entry::new(KEYRING_SERVICE, &key)
    .map_err(|error| format!("Could not open the credential store: {error}"))?;
  match entry.get_password() {
    Ok(secret) => Ok(Some(secret)),
    Err(keyring::Error::NoEntry) => Ok(None),
    Err(error) => Err(format!("Could not read the secret: {error}")),
  }
}

#[tauri::command]
pub async fn secret_delete(key: String) -> Result<(), String> {
  let entry = keyring::Entry::new(KEYRING_SERVICE, &key)
    .map_err(|error| format!("Could not open the credential store: {error}"))?;
  match entry.delete_credential() {
    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
    Err(error) => Err(format!("Could not delete the secret: {error}")),
  }
}

#[tauri::command]
pub async fn write_export_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
  fs::write(&path, &bytes)
    .map_err(|error| format!("Could not write the export file: {error}"))
}

#[tauri::command]
pub async fn app_version() -> String {
  env!("CARGO_PKG_VERSION").to_string()
}
