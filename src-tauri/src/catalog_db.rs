use super::{Library, Result, err};
use rusqlite::{Connection, Row, params};
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cover {
    pub offset: u64,
    pub compressed_size: u64,
    pub size: u64,
    pub method: u16,
    pub media_type: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: String,
    pub title: String,
    pub en: String,
    pub author: String,
    #[serde(rename = "type")]
    pub format: String,
    pub folder: String,
    pub style: String,
    pub size: String,
    pub pinned: bool,
    pub added: i64,
    pub filename: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub object: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cover: Option<Cover>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delete_after: Option<i64>,
}
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    pub progress: f64,
    pub chapter: String,
    pub read_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub section_index: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub location: Option<String>,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookRow {
    #[serde(flatten)]
    pub book: Book,
    #[serde(flatten)]
    pub reading: Reading,
    pub book_version: i64,
    pub reading_version: i64,
}
#[derive(Debug, Deserialize, Serialize)]
pub struct Config {
    pub prefs: Value,
    pub folders: Vec<String>,
    pub version: i64,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    #[serde(flatten)]
    pub config: Config,
    pub next_deletion: Option<i64>,
    pub last_deletion: Option<i64>,
    pub deletion_count: i64,
}
#[derive(Debug, Serialize)]
pub struct Snapshot {
    pub books: Vec<BookRow>,
    #[serde(flatten)]
    pub config: Config,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Selection {
    Ids(Vec<String>),
    Deadline(i64),
}
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    Recent,
    Added,
    Title,
}
#[derive(Deserialize)]
pub struct Query {
    pub folder: String,
    pub search: String,
    pub sort: Sort,
    pub locale: String,
    pub offset: u32,
    pub limit: u32,
}
#[derive(Serialize)]
pub struct Page {
    pub books: Vec<BookRow>,
    pub total: i64,
}
#[derive(Default, Deserialize)]
#[serde(default)]
pub struct Batch {
    pub books: Vec<BookChange>,
    pub reading: Vec<ReadingChange>,
    pub config: Option<Config>,
    pub collection: Option<CollectionChange>,
}
#[derive(Deserialize)]
pub struct CollectionChange {
    pub from: String,
    pub to: String,
    pub members: Option<Vec<String>>,
}
#[derive(Deserialize)]
pub struct BookChange {
    pub expected: i64,
    pub book: Book,
}
#[derive(Deserialize)]
pub struct ReadingChange {
    pub expected: i64,
    pub id: String,
    pub reading: Reading,
}

const SELECT: &str = "SELECT b.id,b.title,b.en,b.author,b.format,b.folder,b.style,b.size,b.pinned,
    b.added,b.filename,b.object,b.cover,b.delete_after,b.version,
    r.progress,r.chapter,r.read_at,r.section_index,r.location,r.version
    FROM books b LEFT JOIN reading_state r ON r.book_id=b.id";

fn decode(row: &Row<'_>) -> rusqlite::Result<BookRow> {
    let cover: Option<String> = row.get(12)?;
    Ok(BookRow {
        book: Book {
            id: row.get(0)?,
            title: row.get(1)?,
            en: row.get(2)?,
            author: row.get(3)?,
            format: row.get(4)?,
            folder: row.get(5)?,
            style: row.get(6)?,
            size: row.get(7)?,
            pinned: row.get(8)?,
            added: row.get(9)?,
            filename: row.get(10)?,
            object: row.get(11)?,
            cover: cover
                .map(|s| serde_json::from_str(&s))
                .transpose()
                .map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(
                        12,
                        rusqlite::types::Type::Text,
                        Box::new(e),
                    )
                })?,
            delete_after: row.get(13)?,
        },
        book_version: row.get(14)?,
        reading: Reading {
            progress: row.get::<_, Option<f64>>(15)?.unwrap_or_default(),
            chapter: row.get::<_, Option<String>>(16)?.unwrap_or_default(),
            read_at: row.get::<_, Option<i64>>(17)?.unwrap_or_default(),
            section_index: row.get(18)?,
            location: row.get(19)?,
        },
        reading_version: row.get::<_, Option<i64>>(20)?.unwrap_or_default(),
    })
}
fn config(db: &Connection) -> rusqlite::Result<Config> {
    db.query_row(
        "SELECT prefs,folders,version FROM library_config WHERE id=1",
        [],
        |row| {
            let folders: Value = row.get(1)?;
            Ok(Config {
                prefs: row.get(0)?,
                folders: serde_json::from_value(folders).map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(
                        1,
                        rusqlite::types::Type::Text,
                        Box::new(e),
                    )
                })?,
                version: row.get(2)?,
            })
        },
    )
}
fn books(
    db: &Connection,
    clause: &str,
    args: impl rusqlite::Params,
) -> rusqlite::Result<Vec<BookRow>> {
    db.prepare(&format!("{SELECT} {clause}"))?
        .query_map(args, decode)?
        .collect()
}
pub(super) fn snapshot(db: &Connection) -> rusqlite::Result<Snapshot> {
    Ok(Snapshot {
        books: books(db, "ORDER BY b.id", [])?,
        config: config(db)?,
    })
}
fn normalized(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}
fn changed(n: usize) -> Result<()> {
    if n == 1 {
        Ok(())
    } else {
        Err("error.conflict".into())
    }
}
impl Library {
    pub fn overview(&self) -> Result<Overview> {
        let mut db = self.db.lock().map_err(err)?;
        let tx = db.transaction().map_err(err)?;
        let config = config(&tx).map_err(err)?;
        let (next_deletion, last_deletion, deletion_count) = tx.query_row(
            "SELECT min(delete_after), max(delete_after),
                (SELECT count(*) FROM books WHERE delete_after=(SELECT max(delete_after) FROM books))
             FROM books WHERE delete_after IS NOT NULL",
            [], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        ).map_err(err)?;
        Ok(Overview {
            config,
            next_deletion,
            last_deletion,
            deletion_count,
        })
    }
    pub fn select_books(&self, selection: Selection) -> Result<Vec<BookRow>> {
        let db = self.db.lock().map_err(err)?;
        match selection {
            Selection::Ids(ids) => books(
                &db,
                "WHERE b.id IN (SELECT value FROM json_each(?1))",
                [serde_json::json!(ids)],
            ),
            Selection::Deadline(deadline) => books(&db, "WHERE b.delete_after=?1", [deadline]),
        }
        .map_err(err)
    }
    pub fn query_books(&self, q: Query) -> Result<Page> {
        if q.limit == 0 || q.limit > 100 {
            return Err("Invalid page size".into());
        }
        let search = normalized(&q.search);
        let mut filter = String::from("WHERE b.delete_after IS NULL");
        let mut args = Vec::new();
        if !q.folder.is_empty() {
            filter.push_str(" AND b.folder=?");
            args.push(rusqlite::types::Value::Text(q.folder));
        }
        if !search.is_empty() {
            filter.push_str(" AND instr(b.search_text,?)>0");
            args.push(search.into());
        }
        let order = match q.sort {
            Sort::Added => "b.added DESC,b.id",
            Sort::Recent => "coalesce(r.read_at,0) DESC,b.added,b.id",
            Sort::Title if q.locale == "zh-CN" => "b.title COLLATE title_zh,b.id",
            Sort::Title => "b.title COLLATE title_en,b.id",
        };
        let mut db = self.db.lock().map_err(err)?;
        let tx = db.transaction().map_err(err)?;
        let total = tx
            .query_row(
                &format!("SELECT count(*) FROM books b {filter}"),
                rusqlite::params_from_iter(&args),
                |r| r.get(0),
            )
            .map_err(err)?;
        args.push(i64::from(q.limit).into());
        args.push(i64::from(q.offset).into());
        let books = books(
            &tx,
            &format!("{filter} ORDER BY {order} LIMIT ? OFFSET ?"),
            rusqlite::params_from_iter(&args),
        )
        .map_err(err)?;
        Ok(Page { books, total })
    }
    pub fn commit(&self, batch: Batch) -> Result<Vec<String>> {
        let mut db = self.db.lock().map_err(err)?;
        let tx = db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(err)?;
        let mut affected = Vec::new();
        let mut check_folders = false;
        if batch.collection.is_some() && batch.config.is_none() {
            return Err("error.conflict".into());
        }
        if let Some(c) = batch.config {
            if let Some(key) = c.prefs["customFont"].as_str() {
                self.object(key)?;
            }
            check_folders = tx
                .query_row(
                    "SELECT folders <> ?1 FROM library_config WHERE id=1",
                    [serde_json::json!(c.folders)],
                    |row| row.get(0),
                )
                .map_err(err)?;
            let updated = tx
                .execute(
                    "UPDATE library_config SET prefs=?1,folders=?2,version=version+1
                 WHERE id=1 AND version=?3",
                    params![c.prefs, serde_json::json!(c.folders), c.version],
                )
                .map_err(err)?;
            changed(updated)?;
        }
        if let Some(edit) = batch.collection {
            if let Some(ids) = edit.members {
                tx.execute("UPDATE books SET folder=?1,version=version+1 WHERE folder=?2 AND id IN (SELECT value FROM json_each(?3))",
                    params![edit.to,edit.from,serde_json::json!(ids)]).map_err(err)?;
            } else {
                let mut stmt = tx
                    .prepare(
                        "UPDATE books SET folder=?1,version=version+1 WHERE folder=?2 RETURNING id",
                    )
                    .map_err(err)?;
                affected = stmt
                    .query_map(params![edit.to, edit.from], |r| r.get(0))
                    .map_err(err)?
                    .collect::<rusqlite::Result<_>>()
                    .map_err(err)?;
            }
        }
        for change in batch.books {
            let b = change.book;
            if !b.folder.is_empty() {
                let exists = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM library_config,json_each(folders) WHERE value=?1)",
                    [&b.folder], |row| row.get::<_,bool>(0),
                ).map_err(err)?;
                if !exists {
                    return Err("error.folderMissing".into());
                }
            }

            if b.delete_after.is_none() {
                if let Some(key) = &b.object {
                    let path = self.object(key)?;
                    if let Some(cover) = &b.cover {
                        cover.validate(path.metadata().map_err(err)?.len())?;
                    }
                }
            }
            let cover = b
                .cover
                .as_ref()
                .map(serde_json::to_string)
                .transpose()
                .map_err(err)?;
            let search = [&b.title, &b.author, &b.en]
                .map(|s| normalized(s))
                .join("\n");
            let sql = if change.expected == 0 {
                "INSERT INTO books(id,title,en,author,format,folder,style,size,pinned,added,filename,object,cover,delete_after,search_text,version)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16+1) ON CONFLICT(id) DO NOTHING"
            } else {
                "UPDATE books SET title=?2,en=?3,author=?4,format=?5,folder=?6,style=?7,size=?8,pinned=?9,added=?10,filename=?11,object=?12,cover=?13,delete_after=?14,search_text=?15,version=version+1 WHERE id=?1 AND version=?16"
            };
            changed(
                tx.execute(
                    sql,
                    params![
                        b.id,
                        b.title,
                        b.en,
                        b.author,
                        b.format,
                        b.folder,
                        b.style,
                        b.size,
                        b.pinned,
                        b.added,
                        b.filename,
                        b.object,
                        cover,
                        b.delete_after,
                        search,
                        change.expected
                    ],
                )
                .map_err(err)?,
            )?;
        }
        for change in batch.reading {
            let r = change.reading;
            let sql = if change.expected == 0 {
                "INSERT INTO reading_state(book_id,progress,chapter,read_at,section_index,location,version) VALUES(?1,?2,?3,?4,?5,?6,?7+1) ON CONFLICT(book_id) DO NOTHING"
            } else {
                "UPDATE reading_state SET progress=?2,chapter=?3,read_at=?4,section_index=?5,location=?6,version=version+1 WHERE book_id=?1 AND version=?7"
            };
            changed(
                tx.execute(
                    sql,
                    params![
                        change.id,
                        r.progress,
                        r.chapter,
                        r.read_at,
                        r.section_index,
                        r.location,
                        change.expected
                    ],
                )
                .map_err(err)?,
            )?;
        }
        if check_folders {
            let missing = tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM books WHERE folder<>'' AND folder NOT IN
                    (SELECT value FROM library_config,json_each(folders)))",
                    [],
                    |row| row.get::<_, bool>(0),
                )
                .map_err(err)?;
            if missing {
                return Err("error.conflict".into());
            }
        }
        tx.commit().map_err(err)?;
        Ok(affected)
    }
}

impl Cover {
    const MAX_BYTES: u64 = 32 * 1024 * 1024;
    pub(super) fn validate(&self, file_size: u64) -> Result<()> {
        if !matches!(self.method, 0 | 8)
            || !matches!(
                self.media_type.as_str(),
                "image/jpeg" | "image/png" | "image/gif" | "image/webp"
            )
            || self.compressed_size == 0
            || self.size == 0
            || self.size > Self::MAX_BYTES
            || self.compressed_size > Self::MAX_BYTES
            || (self.method == 0 && self.size != self.compressed_size)
            || self
                .offset
                .checked_add(self.compressed_size)
                .is_none_or(|end| end > file_size)
        {
            return Err("Invalid EPUB cover range".into());
        }
        Ok(())
    }
}
