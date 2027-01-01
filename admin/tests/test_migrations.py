import sqlite3

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy.exc import OperationalError
from sqlalchemy import create_engine, inspect, text


def run_migration(database_path, monkeypatch):
    url = f'sqlite:///{database_path.as_posix()}'
    monkeypatch.setenv('MIGRATION_DATABASE_URL', url)
    config = Config('alembic.ini')
    command.upgrade(config, 'head')


def test_empty_database_upgrade_is_repeatable_and_preserves_existing_tables(tmp_path, monkeypatch):
    database_path = tmp_path / 'new-project.sqlite3'
    with sqlite3.connect(database_path) as connection:
        connection.execute('CREATE TABLE legacy_project_data (id INTEGER PRIMARY KEY, value TEXT)')
        connection.execute("INSERT INTO legacy_project_data (value) VALUES ('保留记录')")

    run_migration(database_path, monkeypatch)
    run_migration(database_path, monkeypatch)

    engine = create_engine(f'sqlite:///{database_path.as_posix()}')
    try:
        inspector = inspect(engine)
        assert {'users', 'auth_sessions', 'audit_logs', 'alembic_version', 'legacy_project_data'} <= set(
            inspector.get_table_names())
        with engine.connect() as connection:
            assert connection.scalar(text('SELECT value FROM legacy_project_data')) == '保留记录'
            assert connection.scalar(text('SELECT version_num FROM alembic_version')) == '20270101_02'
    finally:
        engine.dispose()


def test_failed_migration_can_be_retried_after_conflict_is_resolved(tmp_path, monkeypatch):
    database_path = tmp_path / 'conflict.sqlite3'
    with sqlite3.connect(database_path) as connection:
        connection.execute('CREATE TABLE users (id INTEGER PRIMARY KEY)')

    with pytest.raises(OperationalError):
        run_migration(database_path, monkeypatch)

    with sqlite3.connect(database_path) as connection:
        connection.execute('DROP TABLE users')
    run_migration(database_path, monkeypatch)

    engine = create_engine(f'sqlite:///{database_path.as_posix()}')
    try:
        assert 'auth_sessions' in inspect(engine).get_table_names()
    finally:
        engine.dispose()


def test_sqlite_backup_restore_path_keeps_schema_and_rows(tmp_path, monkeypatch):
    database_path = tmp_path / 'source.sqlite3'
    backup_path = tmp_path / 'restored.sqlite3'
    run_migration(database_path, monkeypatch)
    engine = create_engine(f'sqlite:///{database_path.as_posix()}')
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO users (id, role, is_active) VALUES ('test-user', 'member', 1)"))
    engine.dispose()

    source = sqlite3.connect(database_path)
    destination = sqlite3.connect(backup_path)
    try:
        source.backup(destination)
    finally:
        destination.close()
        source.close()

    restored_engine = create_engine(f'sqlite:///{backup_path.as_posix()}')
    try:
        with restored_engine.connect() as connection:
            assert connection.scalar(text("SELECT role FROM users WHERE id = 'test-user'")) == 'member'
    finally:
        restored_engine.dispose()
