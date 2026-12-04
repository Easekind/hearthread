//! Immutable book bytes and transactional catalog records have independent lifetimes.
use rusqlite::{Connection, Transaction, TransactionBehavior};
#[path = "catalog_db.rs"]
pub mod catalog_db;
use catalog_db::Snapshot;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
};
use tempfile::NamedTempFile;

pub struct Library {
    pub root: PathBuf,
    covers: PathBuf,
    db: Mutex<Connection>,
    uploads: Mutex<HashMap<u32, Upload>>,
    next_upload: AtomicU32,
}

struct Upload {
    file: NamedTempFile,
    hash: Sha256,
    written: u64,
    expected: u64,
}

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

const APPLICATION_ID: i32 = 0x48545244; // HTRD

fn read_snapshot(path: &Path) -> rusqlite::Result<Snapshot> {
    let db = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON")?;
    let id: i32 = db.pragma_query_value(None, "application_id", |row| row.get(0))?;
    let version: i32 = db.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if id != APPLICATION_ID || version != 2 {
        return Err(rusqlite::Error::InvalidQuery);
    }
    let tables: i64 = db.query_row(
        "SELECT count(*) FROM pragma_table_list WHERE schema='main' AND type='table'
         AND name IN ('books','reading_state','library_config')",
        [],
        |row| row.get(0),
    )?;
    if tables != 3 || db.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(rusqlite::Error::InvalidQuery);
    }
    let integrity: String = db.pragma_query_value(None, "quick_check", |row| row.get(0))?;
    if integrity != "ok" {
        return Err(rusqlite::Error::InvalidQuery);
    }
    catalog_db::snapshot(&db)
}

// Run against either the live catalog or an independent backup snapshot.
fn remove_deleted_records(tx: &Transaction<'_>, deadline: i64) -> Result<HashSet<String>> {
    let mut scan = tx
        .prepare("SELECT object FROM books WHERE delete_after <= ?1 AND object IS NOT NULL")
        .map_err(err)?;
    let objects = scan
        .query_map([deadline], |r| r.get(0))
        .map_err(err)?
        .collect::<rusqlite::Result<HashSet<String>>>()
        .map_err(err)?;
    tx.execute("DELETE FROM books WHERE delete_after <= ?1", [deadline])
        .map_err(err)?;
    Ok(objects)
}

impl Library {
    pub fn open(root: &Path, cache: &Path) -> Result<Self> {
        fs::create_dir_all(root.join("objects")).map_err(err)?;
        let db = Connection::open(root.join("library.sqlite3")).map_err(err)?;
        let version: i64 = db
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(err)?;
        if version != 0 && version != 2 {
            return Err("Unsupported hearthread library format".into());
        }
        db.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;",
        )
        .map_err(err)?;
        for (name, locale) in [("title_zh", "zh-CN"), ("title_en", "en")] {
            let locale = locale.parse::<icu_locale_core::Locale>().map_err(err)?;
            let collator =
                icu_collator::Collator::try_new(locale.into(), Default::default()).map_err(err)?;
            db.create_collation(name, move |a, b| collator.compare(a, b))
                .map_err(err)?;
        }
        db.execute_batch("BEGIN IMMEDIATE").map_err(err)?;
        db.execute_batch(include_str!("schema.sql")).map_err(err)?;
        db.pragma_update(None, "application_id", APPLICATION_ID)
            .map_err(err)?;
        db.execute_batch("PRAGMA user_version=2; COMMIT")
            .map_err(err)?;
        Ok(Self {
            root: root.into(),
            covers: cache.join("covers"),
            db: Mutex::new(db),
            uploads: Mutex::default(),
            next_upload: AtomicU32::default(),
        })
    }
    pub fn snapshot(&self) -> Result<Vec<u8>> {
        let output = NamedTempFile::new_in(&self.root).map_err(err)?;
        let path = output.path().to_str().ok_or("error.backupRead")?;
        self.db
            .lock()
            .map_err(err)?
            .execute("VACUUM INTO ?1", [path])
            .map_err(err)?;
        let mut copy = Connection::open(output.path()).map_err(err)?;
        copy.execute_batch("PRAGMA foreign_keys=ON").map_err(err)?;
        let tx = copy.transaction().map_err(err)?;
        remove_deleted_records(&tx, i64::MAX)?;
        tx.commit().map_err(err)?;
        if copy.total_changes() > 0 {
            copy.execute_batch("VACUUM").map_err(err)?;
        }
        drop(copy);
        fs::read(output.path()).map_err(err)
    }
    pub fn inspect_snapshot(&self, bytes: &[u8]) -> Result<Snapshot> {
        let mut input = NamedTempFile::new_in(&self.root).map_err(err)?;
        input.write_all(bytes).map_err(err)?;
        read_snapshot(input.path()).map_err(|_| "error.backupDatabase".into())
    }
    pub fn purge_deleted(&self, now: i64) -> Result<()> {
        let mut db = self.db.lock().map_err(err)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(err)?;
        let mut objects = remove_deleted_records(&tx, now)?;
        if !objects.is_empty() {
            let mut references = tx
                .prepare(
                    "SELECT object FROM books WHERE object IS NOT NULL
                 UNION ALL SELECT json_extract(prefs,'$.customFont') FROM library_config",
                )
                .map_err(err)?;
            let mut rows = references.query([]).map_err(err)?;
            while let Some(row) = rows.next().map_err(err)? {
                if let Some(key) = row.get::<_, Option<String>>(0).map_err(err)? {
                    objects.remove(&key);
                }
            }
        }
        for digest in objects {
            let path = self.object_path(&digest)?;
            let _ = fs::remove_file(self.covers.join(format!("{digest}.webp")));
            match fs::remove_file(path) {
                Ok(()) => (),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                Err(e) => return Err(err(e)),
            }
        }
        // Until commit the expired records remain a durable list of files to retry.
        tx.commit().map_err(err)
    }
    pub fn pdf_cover_path(&self, digest: &str) -> Result<Option<PathBuf>> {
        self.object_path(digest)?;
        let path = self.covers.join(format!("{digest}.webp"));
        Ok(path.is_file().then_some(path))
    }

    pub fn cache_pdf_cover(
        &self,
        digest: &str,
        width: u32,
        height: u32,
        rgba: &[u8],
    ) -> Result<PathBuf> {
        self.object(digest)?;
        if !(1..=320).contains(&width)
            || !(1..=640).contains(&height)
            || rgba.len() != (width * height * 4) as usize
        {
            return Err("Invalid PDF cover dimensions".into());
        }
        fs::create_dir_all(&self.covers).map_err(err)?;
        let mut file = NamedTempFile::new_in(&self.covers).map_err(err)?;
        image_webp::WebPEncoder::new(file.as_file_mut())
            .encode(rgba, width, height, image_webp::ColorType::Rgba8)
            .map_err(err)?;
        let path = self.covers.join(format!("{digest}.webp"));
        // Serialize publication with original-file removal after a deletion expires.
        let _db = self.db.lock().map_err(err)?;
        self.object(digest)?;
        file.persist(&path).map_err(err)?;
        Ok(path)
    }

    pub fn cover_bytes(&self, id: &str) -> Result<Vec<u8>> {
        let db = self.db.lock().map_err(err)?;
        let (digest, cover): (String, String) = db
            .query_row(
                "SELECT object,cover FROM books WHERE id=?1 AND cover IS NOT NULL",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(err)?;
        let cover: catalog_db::Cover = serde_json::from_str(&cover).map_err(err)?;
        let mut file = fs::File::open(self.object(&digest)?).map_err(err)?;
        drop(db);
        cover.validate(file.metadata().map_err(err)?.len())?;
        file.seek(SeekFrom::Start(cover.offset)).map_err(err)?;
        let slice = file.take(cover.compressed_size);
        let mut bytes = Vec::new();
        if cover.method == 8 {
            flate2::read::DeflateDecoder::new(slice)
                .take(cover.size + 1)
                .read_to_end(&mut bytes)
                .map_err(err)?;
        } else {
            slice
                .take(cover.size)
                .read_to_end(&mut bytes)
                .map_err(err)?;
        }
        if bytes.len() as u64 != cover.size {
            return Err("Invalid EPUB cover length".into());
        }
        Ok(bytes)
    }
    pub fn begin(&self, expected: u64) -> Result<u32> {
        let id = self.next_upload.fetch_add(1, Ordering::Relaxed);
        let file = NamedTempFile::new_in(self.root.join("objects")).map_err(err)?;
        self.uploads.lock().map_err(err)?.insert(
            id,
            Upload {
                file,
                hash: Sha256::new(),
                written: 0,
                expected,
            },
        );
        Ok(id)
    }
    pub fn append(&self, id: u32, offset: u64, bytes: &[u8]) -> Result<()> {
        let mut uploads = self.uploads.lock().map_err(err)?;
        let stage = uploads.get_mut(&id).ok_or("error.uploadClosed")?;
        if offset != stage.written || bytes.len() as u64 > stage.expected - stage.written {
            return Err("error.chunkPosition".into());
        }
        stage.file.write_all(bytes).map_err(err)?;
        stage.hash.update(bytes);
        stage.written += bytes.len() as u64;
        Ok(())
    }
    pub fn cancel(&self, id: u32) -> Result<()> {
        self.uploads.lock().map_err(err)?.remove(&id);
        Ok(())
    }
    pub fn finish(&self, id: u32) -> Result<String> {
        let stage = self
            .uploads
            .lock()
            .map_err(err)?
            .remove(&id)
            .ok_or("error.uploadClosed")?;
        if stage.written != stage.expected {
            return Err("error.incompleteFile".into());
        }
        let digest: String = stage
            .hash
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let path = self.root.join("objects").join(&digest);
        if !path.exists() {
            stage.file.as_file().sync_all().map_err(err)?;
            match stage.file.persist_noclobber(path) {
                Ok(_) => (),
                Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => (),
                Err(e) => return Err(err(e)),
            }
        }
        Ok(digest)
    }
    fn object_path(&self, digest: &str) -> Result<PathBuf> {
        if digest.len() != 64 || !digest.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("error.fileId".into());
        }
        Ok(self.root.join("objects").join(digest))
    }
    pub fn object(&self, digest: &str) -> Result<PathBuf> {
        let path = self.object_path(digest)?;
        if !path.is_file() {
            return Err("error.missingOriginal".into());
        }
        Ok(path)
    }
}
#[cfg(test)]
#[path = "store_tests.rs"]
mod tests;
