import os
import threading
from sqlalchemy import event# pyrefly: ignore [missing-import]
from sqlalchemy.engine import Engine# pyrefly: ignore [missing-import]
from sqlalchemy.pool import NullPool# pyrefly: ignore [missing-import]
from sqlmodel import create_engine, Session, SQLModel# pyrefly: ignore [missing-import]

_project_engines: dict[str, Engine] = {}
_engines_lock = threading.Lock()

@event.listens_for(Engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.close()

# Central Registry Engine
OLD_BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OLD_DB_PATH = os.path.join(OLD_BASE_DIR, 'kontext.db')

BASE_DIR = os.path.expanduser("~/.kontext")
os.makedirs(BASE_DIR, exist_ok=True)
NEW_DB_PATH = os.path.join(BASE_DIR, 'kontext.db')

# Migrate existing db if it exists in old path and not in new path
if os.path.exists(OLD_DB_PATH) and not os.path.exists(NEW_DB_PATH):
    import shutil
    try:
        shutil.copy2(OLD_DB_PATH, NEW_DB_PATH)
        # Also try copying WAL and SHM files
        if os.path.exists(OLD_DB_PATH + "-wal"):
            shutil.copy2(OLD_DB_PATH + "-wal", NEW_DB_PATH + "-wal")
        if os.path.exists(OLD_DB_PATH + "-shm"):
            shutil.copy2(OLD_DB_PATH + "-shm", NEW_DB_PATH + "-shm")
    except Exception as e:
        print(f"Error migrating kontext.db: {e}")

CENTRAL_DATABASE_URL = f"sqlite:///{NEW_DB_PATH.replace(chr(92), '/')}"
central_engine = create_engine(CENTRAL_DATABASE_URL, echo=False, connect_args={"check_same_thread": False})

def get_central_session():
    # Simple migration for central DB
    # pyrefly: ignore [missing-import]
    from sqlalchemy import text
    with central_engine.connect() as conn:
        try:
            columns = [col[1] for col in conn.execute(text("PRAGMA table_info(projectregistry)")).fetchall()]
            if columns and "description" not in columns:
                conn.execute(text("ALTER TABLE projectregistry ADD COLUMN description VARCHAR"))
                conn.commit()
        except Exception as e:
            print(f"Migration error for projectregistry: {e}")
            
    with Session(central_engine) as session:
        yield session

def get_project_engine(project_path: str):
    normalized = os.path.abspath(project_path).replace("\\", "/")
    with _engines_lock:
        cached = _project_engines.get(normalized)
        if cached is not None:
            return cached

        db_dir = os.path.join(normalized, ".kontext")
        os.makedirs(db_dir, exist_ok=True)
        db_path = os.path.join(db_dir, "memory.db")
        db_url = f"sqlite:///{db_path.replace(chr(92), '/')}"
        engine = create_engine(
            db_url,
            echo=False,
            poolclass=NullPool,
            connect_args={"check_same_thread": False}
        )

        # Initialize schema in the local DB once per engine
        SQLModel.metadata.create_all(engine)

        # Simple automatic migration for new columns
        # pyrefly: ignore [missing-import]
        from sqlalchemy import text
        with engine.connect() as conn:
            for table in ["filerecord", "architecturedecision", "projectnote", "fileevent"]:
                try:
                    columns = [col[1] for col in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                    if not columns:
                        continue # Table doesn't exist or is empty

                    if table == "filerecord":
                        if "last_modified" not in columns:
                            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN last_modified DATETIME"))

                    if table in ["architecturedecision", "projectnote"]:
                        if "updated_at" not in columns:
                            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN updated_at DATETIME"))
                        if "tags" not in columns:
                            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN tags VARCHAR"))

                    if table == "architecturedecision":
                        if "impact_scope" not in columns:
                            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN impact_scope VARCHAR"))

                    if table == "projectnote":
                        if "related_files" not in columns:
                            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN related_files VARCHAR"))
                    conn.commit()
                except Exception as e:
                    print(f"Migration error for {table}: {e}")

        _project_engines[normalized] = engine
        return engine

def dispose_project_engine(project_path: str):
    normalized = os.path.abspath(project_path).replace("\\", "/")
    with _engines_lock:
        engine = _project_engines.pop(normalized, None)
    if engine is not None:
        engine.dispose()

def get_project_session(project_path: str) -> Session:
    engine = get_project_engine(project_path)
    return Session(engine)
