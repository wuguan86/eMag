"""建立套餐快照、会员权益、额度流水和兑换记录。

revision: 20270101_03
"""
from alembic import op
import sqlalchemy as sa


revision = '20270101_03'
down_revision = '20270101_02'
branch_labels = None
depends_on = None


def upgrade() -> None:
    mysql = {'mysql_charset': 'utf8mb4', 'mysql_collate': 'utf8mb4_unicode_ci'}
    op.create_table('membership_plan_versions',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('plan_code', sa.String(64), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False), sa.Column('name', sa.String(120), nullable=False),
        sa.Column('entitlements', sa.JSON(), nullable=False), sa.Column('is_published', sa.Boolean(), nullable=False),
        sa.Column('published_at', sa.DateTime(timezone=True)), sa.Column('created_by', sa.String(36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['created_by'], ['users.id'], ondelete='RESTRICT'), sa.PrimaryKeyConstraint('id'), **mysql)
    op.create_index('ix_membership_plan_code_version', 'membership_plan_versions', ['plan_code', 'version'], unique=True)
    op.create_table('memberships',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('user_id', sa.String(36), nullable=False),
        sa.Column('plan_version_id', sa.String(36), nullable=False), sa.Column('plan_snapshot', sa.JSON(), nullable=False),
        sa.Column('source', sa.String(16), nullable=False), sa.Column('credential_id', sa.String(36)),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('status', sa.String(16), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['plan_version_id'], ['membership_plan_versions.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'), sa.PrimaryKeyConstraint('id'), **mysql)
    op.create_index('ix_memberships_user_status_expiry', 'memberships', ['user_id', 'status', 'expires_at'])
    op.create_table('quota_accounts',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('user_id', sa.String(36), nullable=False),
        sa.Column('entitlement_key', sa.String(64), nullable=False),
        sa.Column('period_start', sa.DateTime(timezone=True), nullable=False),
        sa.Column('period_end', sa.DateTime(timezone=True), nullable=False),
        sa.Column('allowance', sa.Integer(), nullable=False), sa.Column('reserved', sa.Integer(), nullable=False),
        sa.Column('consumed', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'), sa.PrimaryKeyConstraint('id'), **mysql)
    op.create_index('ix_quota_accounts_user_entitlement_period', 'quota_accounts',
                    ['user_id', 'entitlement_key', 'period_start'], unique=True)
    op.create_table('quota_ledger',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('user_id', sa.String(36), nullable=False),
        sa.Column('account_id', sa.String(36), nullable=False), sa.Column('request_id', sa.String(100), nullable=False),
        sa.Column('payload_hash', sa.String(64)),
        sa.Column('entitlement_key', sa.String(64), nullable=False), sa.Column('units', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(16), nullable=False), sa.Column('result', sa.JSON()),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['account_id'], ['quota_accounts.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'), sa.UniqueConstraint('request_id'), **mysql)
    op.create_index('ix_quota_ledger_user_created', 'quota_ledger', ['user_id', 'created_at'])
    op.create_table('redemption_campaigns',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('name', sa.String(120), nullable=False),
        sa.Column('plan_version_id', sa.String(36), nullable=False), sa.Column('duration_days', sa.Integer(), nullable=False),
        sa.Column('total_limit', sa.Integer(), nullable=False), sa.Column('used_count', sa.Integer(), nullable=False),
        sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False), sa.Column('created_by', sa.String(36), nullable=False),
        sa.ForeignKeyConstraint(['created_by'], ['users.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['plan_version_id'], ['membership_plan_versions.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'), **mysql)
    op.create_table('redemption_codes',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('campaign_id', sa.String(36), nullable=False),
        sa.Column('code_hash', sa.String(64), nullable=False), sa.Column('is_active', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['campaign_id'], ['redemption_campaigns.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'), sa.UniqueConstraint('code_hash'), **mysql)
    op.create_table('redemption_records',
        sa.Column('id', sa.String(36), nullable=False), sa.Column('user_id', sa.String(36), nullable=False),
        sa.Column('campaign_id', sa.String(36), nullable=False), sa.Column('code_id', sa.String(36), nullable=False),
        sa.Column('request_id', sa.String(100), nullable=False), sa.Column('membership_id', sa.String(36), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['campaign_id'], ['redemption_campaigns.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['code_id'], ['redemption_codes.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['membership_id'], ['memberships.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'), sa.PrimaryKeyConstraint('id'), **mysql)
    op.create_index('ix_redemption_user_request', 'redemption_records', ['user_id', 'request_id'], unique=True)
    op.create_index('ix_redemption_code_once', 'redemption_records', ['code_id'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_redemption_code_once', table_name='redemption_records')
    op.drop_index('ix_redemption_user_request', table_name='redemption_records')
    op.drop_table('redemption_records')
    op.drop_table('redemption_codes')
    op.drop_table('redemption_campaigns')
    op.drop_index('ix_quota_ledger_user_created', table_name='quota_ledger')
    op.drop_table('quota_ledger')
    op.drop_index('ix_quota_accounts_user_entitlement_period', table_name='quota_accounts')
    op.drop_table('quota_accounts')
    op.drop_index('ix_memberships_user_status_expiry', table_name='memberships')
    op.drop_table('memberships')
    op.drop_index('ix_membership_plan_code_version', table_name='membership_plan_versions')
    op.drop_table('membership_plan_versions')
