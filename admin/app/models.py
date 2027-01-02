from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, JSON, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = 'users'
    __table_args__ = (CheckConstraint("role IN ('member', 'admin')", name='ck_users_role'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default='member')
    username: Mapped[str | None] = mapped_column(String(64), unique=True)
    phone: Mapped[str | None] = mapped_column(String(32), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    mfa_secret: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                   server_default=func.now(), onupdate=func.now())


class AuthSession(Base):
    __tablename__ = 'auth_sessions'

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False,
                                                      server_default=func.now())
    device_name: Mapped[str] = mapped_column(String(120), nullable=False, default='未命名设备')
    client_type: Mapped[str] = mapped_column(String(16), nullable=False, default='web')

    __table_args__ = (Index('ix_auth_sessions_user_active', 'user_id', 'revoked_at'),)


class AuditLog(Base):
    __tablename__ = 'audit_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    actor_user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    before_value: Mapped[dict | None] = mapped_column(JSON)
    after_value: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (Index('ix_audit_logs_actor_created', 'actor_user_id', 'created_at'),)


class SmsChallenge(Base):
    __tablename__ = 'sms_challenges'
    __table_args__ = (
        Index('ix_sms_challenges_phone_purpose_created', 'phone', 'purpose', 'created_at'),
        CheckConstraint("purpose IN ('register', 'login', 'reset')", name='ck_sms_challenges_purpose'),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    phone: Mapped[str] = mapped_column(String(16), nullable=False)
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    source_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempts: Mapped[int] = mapped_column(nullable=False, default=0)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivery_status: Mapped[str] = mapped_column(String(16), nullable=False, default='pending')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class MembershipPlanVersion(Base):
    __tablename__ = 'membership_plan_versions'

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    plan_code: Mapped[str] = mapped_column(String(64), nullable=False)
    version: Mapped[int] = mapped_column(nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    entitlements: Mapped[dict] = mapped_column(JSON, nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())

    __table_args__ = (Index('ix_membership_plan_code_version', 'plan_code', 'version', unique=True),)


class Membership(Base):
    __tablename__ = 'memberships'
    __table_args__ = (Index('ix_memberships_user_status_expiry', 'user_id', 'status', 'expires_at'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    plan_version_id: Mapped[str] = mapped_column(ForeignKey('membership_plan_versions.id', ondelete='RESTRICT'), nullable=False)
    plan_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    credential_id: Mapped[str | None] = mapped_column(String(36))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default='active')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class QuotaAccount(Base):
    __tablename__ = 'quota_accounts'
    __table_args__ = (Index('ix_quota_accounts_user_entitlement_period', 'user_id', 'entitlement_key', 'period_start', unique=True),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    entitlement_key: Mapped[str] = mapped_column(String(64), nullable=False)
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    allowance: Mapped[int] = mapped_column(nullable=False)
    reserved: Mapped[int] = mapped_column(nullable=False, default=0)
    consumed: Mapped[int] = mapped_column(nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class QuotaLedger(Base):
    __tablename__ = 'quota_ledger'
    __table_args__ = (Index('ix_quota_ledger_user_created', 'user_id', 'created_at'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    account_id: Mapped[str] = mapped_column(ForeignKey('quota_accounts.id', ondelete='RESTRICT'), nullable=False)
    request_id: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    payload_hash: Mapped[str | None] = mapped_column(String(64))
    entitlement_key: Mapped[str] = mapped_column(String(64), nullable=False)
    units: Mapped[int] = mapped_column(nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class RedemptionCampaign(Base):
    __tablename__ = 'redemption_campaigns'

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    plan_version_id: Mapped[str] = mapped_column(ForeignKey('membership_plan_versions.id', ondelete='RESTRICT'), nullable=False)
    duration_days: Mapped[int] = mapped_column(nullable=False)
    total_limit: Mapped[int] = mapped_column(nullable=False)
    used_count: Mapped[int] = mapped_column(nullable=False, default=0)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)


class RedemptionCode(Base):
    __tablename__ = 'redemption_codes'

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    campaign_id: Mapped[str] = mapped_column(ForeignKey('redemption_campaigns.id', ondelete='RESTRICT'), nullable=False)
    code_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class RedemptionRecord(Base):
    __tablename__ = 'redemption_records'
    __table_args__ = (Index('ix_redemption_user_request', 'user_id', 'request_id', unique=True),
                      Index('ix_redemption_code_once', 'code_id', unique=True))

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    campaign_id: Mapped[str] = mapped_column(ForeignKey('redemption_campaigns.id', ondelete='RESTRICT'), nullable=False)
    code_id: Mapped[str] = mapped_column(ForeignKey('redemption_codes.id', ondelete='RESTRICT'), nullable=False)
    request_id: Mapped[str] = mapped_column(String(100), nullable=False)
    membership_id: Mapped[str] = mapped_column(ForeignKey('memberships.id', ondelete='RESTRICT'), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
