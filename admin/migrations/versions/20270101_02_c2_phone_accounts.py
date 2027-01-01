"""增加手机号验证、设备会话和账号删除所需字段。

revision: 20270101_02
"""
from alembic import op
import sqlalchemy as sa


revision = '20270101_02'
down_revision = '20261231_01'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('auth_sessions', sa.Column('last_used_at', sa.DateTime(timezone=True),
                                             nullable=False, server_default=sa.func.now()))
    op.add_column('auth_sessions', sa.Column('device_name', sa.String(120), nullable=False,
                                             server_default='未命名设备'))
    op.add_column('auth_sessions', sa.Column('client_type', sa.String(16), nullable=False,
                                             server_default='web'))
    op.create_table(
        'sms_challenges',
        sa.Column('id', sa.String(36), nullable=False),
        sa.Column('phone', sa.String(16), nullable=False),
        sa.Column('purpose', sa.String(16), nullable=False),
        sa.Column('code_hash', sa.String(64), nullable=False),
        sa.Column('source_hash', sa.String(64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('consumed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('delivery_status', sa.String(16), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint('id'),
        sa.CheckConstraint("purpose IN ('register', 'login', 'reset')", name='ck_sms_challenges_purpose'),
        mysql_charset='utf8mb4', mysql_collate='utf8mb4_unicode_ci',
    )
    op.create_index('ix_sms_challenges_phone_purpose_created', 'sms_challenges',
                    ['phone', 'purpose', 'created_at'])


def downgrade() -> None:
    op.drop_index('ix_sms_challenges_phone_purpose_created', table_name='sms_challenges')
    op.drop_table('sms_challenges')
    op.drop_column('auth_sessions', 'client_type')
    op.drop_column('auth_sessions', 'device_name')
    op.drop_column('auth_sessions', 'last_used_at')
