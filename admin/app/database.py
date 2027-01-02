from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


def create_database_engine(database_url: str) -> Engine:
    engine = create_engine(database_url, pool_pre_ping=True, pool_recycle=1800)
    if engine.dialect.name == 'mysql':
        # 让 MySQL 生成的创建和更新时间也与应用写入的 UTC 一致。
        event.listen(engine, 'connect', set_mysql_utc)
    return engine


def set_mysql_utc(connection, _connection_record) -> None:
    with connection.cursor() as cursor:
        cursor.execute("SET SESSION time_zone = '+00:00'")


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
