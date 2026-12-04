//! Playwright's test-only transport to the same SQLite library used by the app.
#[path = "../src/store.rs"]
mod store;
use serde_json::{Value, json};
use std::{
    fs,
    io::{self, BufRead},
    path::Path,
};

fn call(library: &store::Library, request: Value) -> Result<Value, String> {
    let args = &request["args"];
    let number = |name: &str| args[name].as_u64().ok_or_else(|| format!("missing {name}"));
    let input = || -> Result<Vec<u8>, String> {
        let name = request["input"].as_str().ok_or("missing payload")?;
        if !name.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
            return Err("invalid payload".into());
        }
        fs::read(library.root.join(name)).map_err(|e| e.to_string())
    };
    Ok(match request["cmd"].as_str().ok_or("missing command")? {
        "library_overview" => json!(library.overview()?),
        "select_books" => json!(library.select_books(
            serde_json::from_value(args["selection"].clone()).map_err(|e| e.to_string())?
        )?),
        "query_books" => json!(library.query_books(
            serde_json::from_value(args["query"].clone()).map_err(|e| e.to_string())?
        )?),
        "pdf_cover_path" => {
            json!(library.pdf_cover_path(args["digest"].as_str().ok_or("missing digest")?)?)
        }
        "cache_pdf_cover" => json!(library.cache_pdf_cover(
            args["digest"].as_str().ok_or("missing digest")?,
            number("width")? as u32,
            number("height")? as u32,
            &input()?
        )?),
        "cover_bytes" => json!(library.cover_bytes(args["id"].as_str().ok_or("missing id")?)?),
        "catalog_snapshot" => json!(library.snapshot()?),
        "inspect_snapshot" => json!(library.inspect_snapshot(&input()?)?),
        "commit" => {
            json!(library.commit(
                serde_json::from_value(args["batch"].clone()).map_err(|e| e.to_string())?
            )?)
        }
        "purge_deleted" => {
            library.purge_deleted(number("now")? as i64)?;
            Value::Null
        }
        "begin_object" => json!(library.begin(number("size")?)?),
        "append_object" => {
            library.append(number("id")? as u32, number("offset")?, &input()?)?;
            Value::Null
        }
        "finish_object" => json!(library.finish(number("id")? as u32)?),
        "cancel_object" => {
            library.cancel(number("id")? as u32)?;
            Value::Null
        }
        "object_path" => json!(library.object(args["digest"].as_str().ok_or("missing digest")?)?),
        "library_location" => json!({"path":library.root,"canOpen":true}),
        name => return Err(format!("Unexpected IPC command {name}")),
    })
}

fn main() {
    let root = std::env::args_os().nth(1).expect("test library directory");
    let library = store::Library::open(Path::new(&root), &Path::new(&root).join("cache")).unwrap();
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let result = serde_json::from_str(&line)
            .map_err(|e| e.to_string())
            .and_then(|r| call(&library, r));
        println!(
            "{}",
            match result {
                Ok(value) => json!({"value":value}),
                Err(error) => json!({"error":error}),
            }
        );
    }
}
