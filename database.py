import os
import sqlite3
from pathlib import Path

DEFAULT_DB_PATH = Path(__file__).parent / "app.db"
DB_PATH = Path(os.getenv("DATABASE_PATH", str(DEFAULT_DB_PATH)))


def get_connection():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _add_missing_columns(conn, table, columns):
    existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
    for name, definition in columns.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")


def init_db():
    conn = get_connection()
    conn.executescript("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        address TEXT DEFAULT '',
        created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS costumes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        description TEXT,
        price INTEGER NOT NULL CHECK (price > 0),
        type TEXT NOT NULL,
        image_url TEXT,
        fabric TEXT DEFAULT '',
        decor TEXT DEFAULT '',
        silhouette TEXT DEFAULT '',
        color TEXT DEFAULT '',
        care TEXT DEFAULT '',
        collection TEXT DEFAULT 'Авторская коллекция',
        created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sizes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        costume_id INTEGER NOT NULL,
        label TEXT NOT NULL,
        chest_min INTEGER, chest_max INTEGER,
        waist_min INTEGER, waist_max INTEGER,
        hips_min INTEGER, hips_max INTEGER,
        height_min INTEGER, height_max INTEGER,
        stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
        FOREIGN KEY (costume_id) REFERENCES costumes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        costume_id INTEGER NOT NULL REFERENCES costumes(id) ON DELETE CASCADE,
        UNIQUE(user_id, costume_id)
    );

    CREATE TABLE IF NOT EXISTS cart_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        costume_id INTEGER NOT NULL,
        size_id INTEGER,
        quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
        added_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (costume_id) REFERENCES costumes(id) ON DELETE CASCADE,
        FOREIGN KEY (size_id) REFERENCES sizes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        email TEXT DEFAULT '',
        phone TEXT NOT NULL,
        address TEXT DEFAULT '',
        comment TEXT DEFAULT '',
        total INTEGER NOT NULL,
        status TEXT DEFAULT 'новый',
        created_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        costume_id INTEGER NOT NULL,
        size_id INTEGER,
        quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
        FOREIGN KEY (costume_id) REFERENCES costumes(id),
        FOREIGN KEY (size_id) REFERENCES sizes(id)
    );

    CREATE INDEX IF NOT EXISTS idx_sizes_costume ON sizes(costume_id);
    CREATE INDEX IF NOT EXISTS idx_cart_user ON cart_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    """)

    _add_missing_columns(conn, "users", {"phone": "TEXT DEFAULT ''", "address": "TEXT DEFAULT ''"})
    _add_missing_columns(conn, "costumes", {
        "fabric": "TEXT DEFAULT ''",
        "decor": "TEXT DEFAULT ''",
        "silhouette": "TEXT DEFAULT ''",
        "color": "TEXT DEFAULT ''",
        "care": "TEXT DEFAULT ''",
        "collection": "TEXT DEFAULT 'Авторская коллекция'",
    })
    _add_missing_columns(conn, "sizes", {"stock": "INTEGER NOT NULL DEFAULT 0"})
    _add_missing_columns(conn, "orders", {"address": "TEXT DEFAULT ''", "email": "TEXT DEFAULT ''"})

    conn.commit()
    conn.close()


if __name__ == "__main__":
    init_db()
    print("База создана:", DB_PATH)
