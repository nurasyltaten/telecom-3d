"""music link inside a donation

Revision ID: 5d1f0a7c3b42
Revises: 2c62257c9bec
Create Date: 2026-12-23 09:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = '5d1f0a7c3b42'
down_revision: Union[str, Sequence[str], None] = '2c62257c9bec'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('donations', sa.Column('music_url', sa.String(length=300), nullable=True))
    op.add_column('payment_signals', sa.Column('music_url', sa.String(length=300), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('payment_signals') as b:
        b.drop_column('music_url')
    with op.batch_alter_table('donations') as b:
        b.drop_column('music_url')
