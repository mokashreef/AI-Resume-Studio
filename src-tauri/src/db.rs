use serde_json::{Map, Value};
use std::path::Path;
use std::sync::MutexGuard;

#[derive(Debug, serde::Deserialize)]
pub struct CommandStatement {
  pub sql: String,
  #[serde(default)]
  pub params: Vec<Value>,
}

pub fn open_connection(directory: &Path) -> Result<rusqlite::Connection, String> {
  std::fs::create_dir_all(directory)
    .map_err(|error| format!("Could not create the application data directory: {error}"))?;
  let path = directory.join("ai-resume-studio.sqlite");
  let connection = rusqlite::Connection::open(&path)
    .map_err(|error| format!("Could not open the local database: {error}"))?;
  connection
    .execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
    .map_err(|error| format!("Could not configure the local database: {error}"))?;
  // The frontend owns schema creation and migrations (`src/lib/db/schema.ts`) so
  // the desktop and browser adapters always run exactly the same DDL.
  Ok(connection)
}

fn to_sql_value(value: &Value) -> rusqlite::types::Value {
  match value {
    Value::Null => rusqlite::types::Value::Null,
    Value::Bool(flag) => rusqlite::types::Value::Integer(if *flag { 1 } else { 0 }),
    Value::Number(number) => {
      if let Some(integer) = number.as_i64() {
        rusqlite::types::Value::Integer(integer)
      } else if let Some(unsigned) = number.as_u64() {
        rusqlite::types::Value::Integer(unsigned as i64)
      } else {
        rusqlite::types::Value::Real(number.as_f64().unwrap_or(0.0))
      }
    }
    Value::String(text) => rusqlite::types::Value::Text(text.clone()),
    other => rusqlite::types::Value::Text(other.to_string()),
  }
}

fn bind_values(params: &[Value]) -> Vec<rusqlite::types::Value> {
  params.iter().map(to_sql_value).collect()
}

pub fn select_all(
  connection: &MutexGuard<'_, rusqlite::Connection>,
  sql: &str,
  params: &[Value],
) -> Result<Vec<Value>, String> {
  let bound = bind_values(params);
  let mut statement = connection
    .prepare(sql)
    .map_err(|error| format!("Could not prepare the query: {error}"))?;
  let mut rows = statement
    .query(rusqlite::params_from_iter(bound.iter()))
    .map_err(|error| format!("Could not run the query: {error}"))?;
  let mut result = Vec::new();
  while let Some(row) = rows
    .next()
    .map_err(|error| format!("Could not read a row: {error}"))?
  {
    let mut map = Map::new();
    // `column_count`/`column_name` live on `Statement` (via `Row::as_ref`),
    // not on `Row` itself.
    let column_count = row.as_ref().column_count();
    for index in 0..column_count {
      let column = row.as_ref().column_name(index).unwrap_or("").to_string();
      let value: rusqlite::types::Value = row
        .get(index)
        .map_err(|error| format!("Could not read a column: {error}"))?;
      let json = match value {
        rusqlite::types::Value::Null => Value::Null,
        rusqlite::types::Value::Integer(number) => Value::from(number),
        rusqlite::types::Value::Real(number) => Value::from(number),
        rusqlite::types::Value::Text(text) => Value::String(text),
        rusqlite::types::Value::Blob(bytes) => {
          Value::String(String::from_utf8_lossy(&bytes).into_owned())
        }
      };
      map.insert(column, json);
    }
    result.push(Value::Object(map));
  }
  Ok(result)
}

pub fn execute(
  connection: &MutexGuard<'_, rusqlite::Connection>,
  sql: &str,
  params: &[Value],
) -> Result<i64, String> {
  let bound = bind_values(params);
  let mut statement = connection
    .prepare(sql)
    .map_err(|error| format!("Could not prepare the statement: {error}"))?;
  let affected = statement
    .execute(rusqlite::params_from_iter(bound.iter()))
    .map_err(|error| format!("Could not execute the statement: {error}"))?;
  Ok(affected as i64)
}

pub fn batch(
  connection: &MutexGuard<'_, rusqlite::Connection>,
  statements: &[CommandStatement],
) -> Result<(), String> {
  let transaction = connection
    .unchecked_transaction()
    .map_err(|error| format!("Could not start a transaction: {error}"))?;
  for statement in statements {
    let bound = bind_values(&statement.params);
    let mut prepared = transaction
      .prepare(&statement.sql)
      .map_err(|error| format!("Could not prepare statement: {error}"))?;
    prepared
      .execute(rusqlite::params_from_iter(bound.iter()))
      .map_err(|error| format!("Could not execute statement: {error}"))?;
  }
  transaction
    .commit()
    .map_err(|error| format!("Could not commit the transaction: {error}"))
}
