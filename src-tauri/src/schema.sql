CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL, en TEXT NOT NULL, author TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('EPUB','PDF','MD')),
    folder TEXT NOT NULL, style TEXT NOT NULL, size TEXT NOT NULL,
    pinned INTEGER NOT NULL CHECK (pinned IN (0,1)),
    added INTEGER NOT NULL, filename TEXT NOT NULL, object TEXT,
    cover TEXT CHECK (cover IS NULL OR (format = 'EPUB' AND object IS NOT NULL AND json_valid(cover))),
    delete_after INTEGER, search_text TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version > 0)
) STRICT;
CREATE INDEX IF NOT EXISTS books_added ON books(added DESC,id) WHERE delete_after IS NULL;
CREATE INDEX IF NOT EXISTS books_folder ON books(folder);
CREATE INDEX IF NOT EXISTS books_expiry ON books(delete_after) WHERE delete_after IS NOT NULL;
CREATE TABLE IF NOT EXISTS reading_state (
    book_id TEXT PRIMARY KEY NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    progress REAL NOT NULL CHECK (progress BETWEEN 0 AND 100),
    chapter TEXT NOT NULL, section_index INTEGER CHECK (section_index >= 0),
    location TEXT, read_at INTEGER NOT NULL, version INTEGER NOT NULL CHECK (version > 0)
) STRICT;
CREATE TABLE IF NOT EXISTS library_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    prefs TEXT NOT NULL CHECK (json_type(prefs) = 'object'),
    folders TEXT NOT NULL CHECK (json_type(folders) = 'array'),
    version INTEGER NOT NULL
) STRICT;
INSERT OR IGNORE INTO library_config VALUES (1,'{}','[]',0);
