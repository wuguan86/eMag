from datetime import datetime, timezone


def as_utc(value: datetime) -> datetime:
    # SQLite 和 MySQL 的 DATETIME 可能省略时区，库内时间按 UTC 解释。
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
