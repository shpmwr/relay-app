"""
Async SQLAlchemy engine and session factory.
"""
import logging

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

logger = logging.getLogger("relay.db")

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_models():
    """Create all tables if they do not already exist, and add any columns
    that exist in the models but not yet in the database.

    For a real production deployment you would use Alembic migrations instead
    (a starter alembic.ini/env.py is included), but this create_all +
    lightweight column sync is safe and convenient for local development,
    where the Postgres data volume tends to persist across code changes.
    """
    from sqlalchemy import text

    from app.models import block, chat, message, user  # noqa: F401 (ensure models are registered)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

        # One-off relaxations for columns whose constraints changed after the
        # table already existed (create_all/column-sync only ever adds columns,
        # it never alters existing ones). Safe to run every startup - a no-op
        # if already applied.
        try:
            await conn.execute(text('ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL'))
        except Exception:
            pass

        # Additive column sync: for each mapped table/column, add it with a
        # server-side default if the database doesn't have it yet. This only
        # ever adds columns, never drops or alters existing ones.
        for table in Base.metadata.sorted_tables:
            existing_columns_result = await conn.execute(
                text(
                    "SELECT column_name FROM information_schema.columns WHERE table_name = :t"
                ),
                {"t": table.name},
            )
            existing_columns = {row[0] for row in existing_columns_result.fetchall()}
            if not existing_columns:
                continue  # table itself is new; create_all already handled it

            for column in table.columns:
                if column.name in existing_columns:
                    continue
                col_type = column.type.compile(dialect=conn.dialect)
                default_clause = ""
                if column.default is not None and column.default.is_scalar:
                    value = column.default.arg
                    if isinstance(value, bool):
                        default_clause = f" DEFAULT {str(value).upper()}"
                    elif isinstance(value, (int, float)):
                        default_clause = f" DEFAULT {value}"
                    elif isinstance(value, str):
                        escaped = value.replace("'", "''")
                        default_clause = f" DEFAULT '{escaped}'"
                nullable_clause = "" if column.nullable else " NOT NULL"
                await conn.execute(
                    text(
                        f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" '
                        f"{col_type}{default_clause}{nullable_clause}"
                    )
                )
                logger.info("Added missing column %s.%s", table.name, column.name)

    logger.info("Database tables verified/created/synced.")
