import os
import sqlite3

DATABASE_URL = os.getenv("DATABASE_URL")
DB_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "paper_trading.db")

class UnifiedCursor:
    """Translates SQLite '?' placeholders to PostgreSQL '%s' transparently."""
    def __init__(self, cursor, is_postgres: bool):
        self._cursor = cursor
        self._is_postgres = is_postgres

    def execute(self, query: str, params: tuple = ()):
        if self._is_postgres:
            query = query.replace("?", "%s")
        return self._cursor.execute(query, params)

    def fetchone(self):
        return self._cursor.fetchone()

    def fetchall(self):
        return self._cursor.fetchall()

class UnifiedConnection:
    def __init__(self, conn, is_postgres: bool):
        self._conn = conn
        self._is_postgres = is_postgres

    def cursor(self):
        return UnifiedCursor(self._conn.cursor(), self._is_postgres)

    def commit(self):
        self._conn.commit()

    def close(self):
        self._conn.close()

def get_connection():
    if DATABASE_URL:
        import psycopg2
        conn = psycopg2.connect(DATABASE_URL)
        return UnifiedConnection(conn, is_postgres=True)
    conn = sqlite3.connect(DB_PATH)
    return UnifiedConnection(conn, is_postgres=False)

def init_db():
    conn = get_connection()
    c = conn.cursor()
    id_col = "SERIAL PRIMARY KEY" if DATABASE_URL else "INTEGER PRIMARY KEY AUTOINCREMENT"

    c.execute("""
        CREATE TABLE IF NOT EXISTS portfolio (
            id INTEGER PRIMARY KEY,
            inr_cash REAL,
            usd_cash REAL,
            total_trades INTEGER
        )
    """)

    c.execute(f"""
        CREATE TABLE IF NOT EXISTS orders (
            id {id_col},
            ticker TEXT,
            action TEXT,
            quantity INTEGER,
            executed_price REAL,
            stop_loss REAL,
            take_profit REAL,
            fee REAL,
            status TEXT,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute(f"""
        CREATE TABLE IF NOT EXISTS audit_ledger (
            id {id_col},
            ticker TEXT,
            proposed_action TEXT,
            final_action TEXT,
            confidence REAL,
            override_reason TEXT,
            prev_hash TEXT,
            record_hash TEXT,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute(f"""
        CREATE TABLE IF NOT EXISTS shadow_orders (
            id {id_col},
            ticker TEXT,
            blocked_action TEXT,
            entry_price REAL,
            quantity INTEGER,
            reason TEXT,
            status TEXT DEFAULT 'ACTIVE',
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    c.execute("SELECT COUNT(*) FROM portfolio")
    if c.fetchone()[0] == 0:
        c.execute("""
            INSERT INTO portfolio (id, inr_cash, usd_cash, total_trades)
            VALUES (1, 100000.0, 10000.0, 0)
        """)

    conn.commit()
    conn.close()