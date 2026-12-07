mod store;
use store::{
    Library,
    catalog_db::{Batch, BookRow, Overview, Page, Query, Selection, Snapshot},
};
use tauri::{
    Manager, State,
    ipc::{InvokeBody, Request, Response},
};

#[tauri::command]
async fn library_overview(library: State<'_, Library>) -> Result<Overview, String> {
    library.overview()
}
#[tauri::command]
async fn query_books(library: State<'_, Library>, query: Query) -> Result<Page, String> {
    library.query_books(query)
}
#[tauri::command]
async fn select_books(
    library: State<'_, Library>,
    selection: Selection,
) -> Result<Vec<BookRow>, String> {
    library.select_books(selection)
}
#[tauri::command]
async fn cover_bytes(library: State<'_, Library>, id: String) -> Result<Response, String> {
    library.cover_bytes(&id).map(Response::new)
}
#[tauri::command]
async fn pdf_cover_path(
    library: State<'_, Library>,
    digest: String,
) -> Result<Option<std::path::PathBuf>, String> {
    library.pdf_cover_path(&digest)
}
#[tauri::command]
async fn cache_pdf_cover(
    library: State<'_, Library>,
    request: Request<'_>,
) -> Result<std::path::PathBuf, String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .ok_or("Invalid PDF cover header")
    };
    let digest = header("x-digest")?;
    let width = header("x-width")?
        .parse()
        .map_err(|_| "Invalid PDF cover width")?;
    let height = header("x-height")?
        .parse()
        .map_err(|_| "Invalid PDF cover height")?;
    match request.body() {
        InvokeBody::Raw(bytes) => library.cache_pdf_cover(digest, width, height, bytes),
        InvokeBody::Json(value) => library.cache_pdf_cover(
            digest,
            width,
            height,
            &serde_json::from_value::<Vec<u8>>(value.clone()).map_err(|e| e.to_string())?,
        ),
    }
}
#[tauri::command]
async fn catalog_snapshot(library: State<'_, Library>) -> Result<Response, String> {
    library.snapshot().map(Response::new)
}
#[tauri::command]
async fn inspect_snapshot(
    library: State<'_, Library>,
    request: Request<'_>,
) -> Result<Snapshot, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => library.inspect_snapshot(bytes),
        InvokeBody::Json(value) => library.inspect_snapshot(
            &serde_json::from_value::<Vec<u8>>(value.clone())
                .map_err(|_| "error.backupDatabase")?,
        ),
    }
}
#[tauri::command]
async fn commit(library: State<'_, Library>, batch: Batch) -> Result<Vec<String>, String> {
    library.commit(batch)
}
#[tauri::command]
async fn purge_deleted(library: State<'_, Library>, now: i64) -> Result<(), String> {
    library.purge_deleted(now)
}
#[tauri::command]
async fn append_object(library: State<'_, Library>, request: Request<'_>) -> Result<(), String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| "error.chunkId".to_string())
    };
    let id = header("x-upload")?.parse().map_err(|_| "error.uploadId")?;
    let offset = header("x-offset")?.parse().map_err(|_| "error.offset")?;
    match request.body() {
        InvokeBody::Raw(bytes) => library.append(id, offset, bytes),
        // Android WebView can encode binary IPC bodies as JSON arrays.
        InvokeBody::Json(value) => library.append(
            id,
            offset,
            &serde_json::from_value::<Vec<u8>>(value.clone()).map_err(|e| e.to_string())?,
        ),
    }
}
#[tauri::command]
async fn begin_object(library: State<'_, Library>, size: u64) -> Result<u32, String> {
    library.begin(size)
}
#[tauri::command]
async fn finish_object(library: State<'_, Library>, id: u32) -> Result<String, String> {
    library.finish(id)
}
#[tauri::command]
async fn cancel_object(library: State<'_, Library>, id: u32) -> Result<(), String> {
    library.cancel(id)
}
#[tauri::command]
fn object_path(library: State<'_, Library>, digest: String) -> Result<std::path::PathBuf, String> {
    library.object(&digest)
}
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryLocation {
    path: std::path::PathBuf,
    can_open: bool,
}
#[tauri::command]
fn library_location(library: State<'_, Library>) -> LibraryLocation {
    LibraryLocation {
        path: library.root.clone(),
        can_open: cfg!(desktop),
    }
}
pub fn builder() -> tauri::Builder<tauri::Wry> {
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let root = app.path().app_data_dir()?.join("library");
            let cache = app.path().app_cache_dir()?;
            app.manage(Library::open(&root, &cache).map_err(std::io::Error::other)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            library_overview,
            query_books,
            select_books,
            cover_bytes,
            pdf_cover_path,
            cache_pdf_cover,
            catalog_snapshot,
            inspect_snapshot,
            commit,
            purge_deleted,
            begin_object,
            append_object,
            finish_object,
            cancel_object,
            object_path,
            library_location
        ])
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    builder()
        .run(tauri::generate_context!())
        .expect("hearthread runtime failed")
}
