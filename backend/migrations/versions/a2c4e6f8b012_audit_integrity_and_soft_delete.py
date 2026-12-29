"""Add soft-delete archival on reports and DB-level append-only triggers.

Revision ID: a2c4e6f8b012
Revises: 9b4e421e83d2
Create Date: 2026-12-28
"""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a2c4e6f8b012"
down_revision: Union[str, None] = "9b4e421e83d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Soft-delete / archival columns on infrastructure_reports
    with op.batch_alter_table("infrastructure_reports") as batch_op:
        batch_op.add_column(
            sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch_op.add_column(
            sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index(
            "ix_infrastructure_reports_is_archived", ["is_archived"], unique=False
        )

    # 2. Prevent cascade-deletion of status_history when a report row is touched
    with op.batch_alter_table("status_history") as batch_op:
        batch_op.create_foreign_key(
            "fk_status_history_report_restrict",
            "infrastructure_reports",
            ["report_id"],
            ["id"],
            ondelete="RESTRICT",
        )

    # 3. Database-level append-only triggers for SQLite (blocks raw SQL UPDATE/DELETE)
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_status_history_no_update
            BEFORE UPDATE ON status_history
            BEGIN
                SELECT RAISE(ABORT, 'status_history is append-only and cannot be updated');
            END;
            """
        )
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_status_history_no_delete
            BEFORE DELETE ON status_history
            BEGIN
                SELECT RAISE(ABORT, 'status_history is append-only and cannot be deleted');
            END;
            """
        )
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
            BEFORE UPDATE ON audit_events
            BEGIN
                SELECT RAISE(ABORT, 'audit_events is append-only and cannot be updated');
            END;
            """
        )
        op.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
            BEFORE DELETE ON audit_events
            BEGIN
                SELECT RAISE(ABORT, 'audit_events is append-only and cannot be deleted');
            END;
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.execute("DROP TRIGGER IF EXISTS trg_audit_events_no_delete;")
        op.execute("DROP TRIGGER IF EXISTS trg_audit_events_no_update;")
        op.execute("DROP TRIGGER IF EXISTS trg_status_history_no_delete;")
        op.execute("DROP TRIGGER IF EXISTS trg_status_history_no_update;")

    with op.batch_alter_table("infrastructure_reports") as batch_op:
        batch_op.drop_index("ix_infrastructure_reports_is_archived")
        batch_op.drop_column("archived_at")
        batch_op.drop_column("is_archived")
