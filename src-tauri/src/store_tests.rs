use super::*;
use catalog_db::Selection;
use serde_json::{Value, json};

fn batch(changes: Value) -> catalog_db::Batch {
    serde_json::from_value(changes).unwrap()
}
fn book(id: &str) -> Value {
    json!({"id":id,"title":id,"en":"","author":"","type":"MD","folder":"","style":"imported","size":"1 KB","pinned":false,"added":1,"filename":"book.md"})
}
fn insert(book: Value) -> Value {
    json!({"expected":0,"book":book})
}
fn reading(id: &str, p: i64, version: i64) -> Value {
    json!({"id":id,"reading":{"chapter":"","progress":p,"readAt":5},"expected":version})
}
fn put(lib: &Library, bytes: &[u8]) -> String {
    let id = lib.begin(bytes.len() as u64).unwrap();
    lib.append(id, 0, bytes).unwrap();
    lib.finish(id).unwrap()
}
#[test]
fn revisions_are_independent_and_conflicts_roll_back_the_batch() {
    let dir = tempfile::tempdir().unwrap();
    let lib = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    let id = lib.begin(8).unwrap();
    lib.append(id, 0, b"# A ").unwrap();
    assert!(lib.append(id, 0, b"x").is_err());
    lib.append(id, 4, b"book").unwrap();
    let digest = lib.finish(id).unwrap();
    assert_eq!(digest, put(&lib, b"# A book"));
    assert!(lib.finish(lib.begin(12).unwrap()).is_err());
    assert!(lib.object("../library.sqlite3").is_err());
    let mut original = book("a");
    original["object"] = json!(digest);
    lib.commit(batch(
        json!({"books":[insert(original.clone())],"reading":[reading("a",20,0)]}),
    ))
    .unwrap();
    original["title"] = json!("Renamed");
    lib.commit(batch(json!({"books":[{"expected":1,"book":original}]})))
        .unwrap();
    lib.commit(batch(json!({"reading":[reading("a",70,1)]})))
        .unwrap();
    let copy = lib.snapshot().unwrap();
    assert!(
        lib.commit(batch(
            json!({"books":[insert(book("b"))],"reading":[reading("a",1,1)]})
        ))
        .is_err()
    );
    assert!(
        lib.commit(batch(json!({"reading":[reading("unknown",0,0)]})))
            .is_err()
    );
    lib.commit(batch(json!({"reading":[reading("a",80,2)]})))
        .unwrap();
    let saved = lib.inspect_snapshot(&copy).unwrap();
    assert_eq!(saved.books.len(), 1);
    assert_eq!(saved.books[0].reading.progress, 70.);
    assert_eq!(saved.books[0].book.title, "Renamed");
    assert_eq!(saved.books[0].book_version, 2);
    assert!(lib.inspect_snapshot(b"invalid").is_err());
    drop(lib);
    let reopened = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    let rows = reopened
        .select_books(Selection::Ids(vec!["a".into(), "b".into()]))
        .unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].reading.progress, 80.);
    assert_eq!(
        fs::read(reopened.object(&digest).unwrap()).unwrap(),
        b"# A book"
    );
}
#[test]
fn purge_cascades_preserves_font_and_recovers_after_interruption() {
    let dir = tempfile::tempdir().unwrap();
    let lib = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    let font = put(&lib, b"shared font");
    let key = "a".repeat(64);
    let invalid = lib.object_path(&key).unwrap();
    fs::create_dir(&invalid).unwrap();
    let mut first = book("first");
    first["object"] = json!(key);
    first["deleteAfter"] = json!(10);
    let mut second = book("second");
    second["object"] = json!(font);
    second["deleteAfter"] = json!(20);
    lib.commit(batch(json!({"books":[insert(first),insert(second)],"reading":[reading("first",1,0),reading("second",3,0)],
        "config":{"prefs":{"customFont":font},"folders":[],"version":0}}))).unwrap();
    let snapshot = lib.inspect_snapshot(&lib.snapshot().unwrap()).unwrap();
    assert!(snapshot.books.is_empty());
    assert_eq!(snapshot.config.prefs["customFont"], font);
    assert_eq!(lib.overview().unwrap().next_deletion, Some(10));
    lib.purge_deleted(9).unwrap();
    assert!(lib.purge_deleted(10).is_err());
    assert_eq!(lib.overview().unwrap().next_deletion, Some(10));
    fs::remove_dir(&invalid).unwrap();
    lib.purge_deleted(10).unwrap();
    drop(lib);
    let lib = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    assert_eq!(lib.overview().unwrap().next_deletion, Some(20));
    lib.purge_deleted(20).unwrap();
    assert!(lib.object(&font).is_ok());
    assert_eq!(lib.overview().unwrap().next_deletion, None);
    let db = lib.db.lock().unwrap();
    assert_eq!(
        db.query_row("SELECT count(*) FROM reading_state", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn page_queries_match_normalized_text_and_keep_ties_stable() {
    let dir = tempfile::tempdir().unwrap();
    let lib = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    let mut books = Vec::new();
    for id in ["c", "a", "b", "d"] {
        let mut b = book(id);
        b["title"] = json!("ÉTUDE\n  選集 100%");
        if id != "d" {
            b["folder"] = json!("Essays");
        }
        books.push(insert(b));
    }
    lib.commit(batch(
        json!({"config":{"version":0,"prefs":{},"folders":["Essays"]},
        "books":books,"reading":[reading("b",25,0)]}),
    ))
    .unwrap();
    let query = |offset| {
        lib.query_books(serde_json::from_value(json!({
        "sort":"recent","folder":"Essays","search":"étude 選集 100%","offset":offset,"limit":2,"locale":"zh-CN"
    })).unwrap()).unwrap()
    };
    let page = query(0);
    assert_eq!(page.total, 3);
    assert_eq!(page.books[0].book.id, "b");
    assert_eq!(page.books[1].book.id, "a");
    assert_eq!(query(2).books[0].book.id, "c");
    assert!(query(4).books.is_empty());
    let result = lib.commit(batch(
        json!({"config":{"version":1,"prefs":{},"folders":[]}}),
    ));
    assert!(result.is_err());
    assert_eq!(lib.overview().unwrap().config.folders, ["Essays"]);
}

#[test]
fn pdf_cover_is_disposable_and_expires_with_its_original() {
    let dir = tempfile::tempdir().unwrap();
    let lib = Library::open(dir.path(), &dir.path().join("cache")).unwrap();
    let digest = put(&lib, b"%PDF-fixture");
    assert!(lib.pdf_cover_path(&digest).unwrap().is_none());
    assert!(lib.pdf_cover_path("../escape").is_err());
    assert!(lib.cache_pdf_cover(&digest, 999, 1, &[]).is_err());
    assert!(lib.cache_pdf_cover(&digest, 1, 1, &[0]).is_err());
    let cover = lib.cache_pdf_cover(&digest, 1, 1, &[255; 4]).unwrap();
    assert_eq!(&fs::read(&cover).unwrap()[8..12], b"WEBP");
    let mut original = book("test");
    original["object"] = json!(digest);
    original["deleteAfter"] = json!(10);
    lib.commit(batch(json!({"books":[insert(original)]})))
        .unwrap();
    lib.purge_deleted(9).unwrap();
    assert!(cover.exists());
    lib.purge_deleted(10).unwrap();
    assert!(!cover.exists());
    assert!(lib.cache_pdf_cover(&digest, 1, 1, &[255; 4]).is_err());
}
