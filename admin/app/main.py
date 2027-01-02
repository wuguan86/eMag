import asyncio
import logging
import os
import re
from hashlib import sha256
import json
from collections.abc import Awaitable
from contextlib import asynccontextmanager
from time import perf_counter
from typing import TypeVar

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi import Depends, Header
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .admin_overview import router as admin_overview_router
from .admin_users import router as admin_users_router
from .auth.routes import router as admin_auth_router
from .auth.phone import router as account_auth_router
from .database import create_database_engine, create_session_factory
from .model import ModelError, NameModel
from .memberships import router as membership_router
from .quotas import router as quota_router
from .quotas.routes import finish_model_quota
from .rate_limit import SlidingWindowLimiter
from .auth.routes import get_current_user, get_database_session
from .memberships.routes import current_entitlements, period_bounds, utc_now
from .models import QuotaAccount, QuotaLedger, User
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from uuid import uuid4
from .names import RefinedName, RefineRequest, TranslatedNames, TranslateRequest
from .settings import Settings
from .service_logging import service_logging


logger = logging.getLogger('uvicorn.error')
NameResult = TypeVar('NameResult', RefinedName, TranslatedNames)


def create_app(settings: Settings | None = None, *, model_transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        config = settings or Settings.from_environment()
        async with service_logging() as operation_logger, httpx.AsyncClient(transport=model_transport, timeout=15) as client:
            application.state.operation_logger = operation_logger
            application.state.name_model = NameModel(config, client)
            application.state.name_limiter = SlidingWindowLimiter()
            application.state.name_system_limit = 300
            application.state.admin_mfa_encryption_key = config.admin_mfa_encryption_key
            application.state.allowed_origins = config.allowed_origins
            engine = create_database_engine(config.database_url) if config.database_url else None
            application.state.session_factory = create_session_factory(engine) if engine else None
            yield
            if engine:
                engine.dispose()

    application = FastAPI(title='GPSR 品名服务', lifespan=lifespan)
    application.include_router(admin_auth_router)
    application.include_router(account_auth_router)
    application.include_router(membership_router)
    application.include_router(quota_router)
    application.include_router(admin_users_router)
    application.include_router(admin_overview_router)

    @application.middleware('http')
    async def prevent_admin_caching(request: Request, call_next):
        if request.url.path == '/api/v1/gpsr/names/translate' and request.method == 'POST':
            client_version = request.headers.get('x-client-version', '').strip()
            if not client_version:
                version_label = 'legacy'
            else:
                version_label = client_version if re.fullmatch(
                    r'[A-Za-z0-9._+-]{1,32}', client_version) else 'invalid'
            operation_logger = getattr(request.app.state, 'operation_logger', logger)
            operation_logger.info('GPSR 翻译客户端版本调用，版本 %s。', version_label)
        response = await call_next(request)
        if request.url.path.startswith('/api/v1/admin/'):
            response.headers['Cache-Control'] = 'no-store'
        return response
    cors_origins = settings.allowed_origins if settings else tuple(
        origin.strip().rstrip('/') for origin in os.getenv('CORS_ALLOWED_ORIGINS', '').split(',')
        if origin.strip())
    if cors_origins:
        application.add_middleware(CORSMiddleware, allow_origins=list(cors_origins),
                                   allow_credentials=True, allow_methods=['GET', 'POST', 'DELETE'],
                                   allow_headers=['Authorization', 'Content-Type', 'X-CSRF-Token', 'Idempotency-Key',
                                                  'X-Client-Version'])

    @application.exception_handler(RequestValidationError)
    async def invalid_request(_request: Request, error: RequestValidationError) -> JSONResponse:
        # 校验错误只返回字段提示，避免 FastAPI 的默认响应回显商品原标题。
        if _request.url.path.startswith('/api/v1/admin/'):
            return JSONResponse(status_code=422, content={'detail': '管理请求的必填项、格式或数值范围无效。'})
        language_error = any(item['loc'][-1:] == ('sourceLanguage',) for item in error.errors())
        content = {'detail': '请确认并选择正确的原文语言。' if language_error
                   else '品名请求格式或长度无效，请检查后重试。'}
        if _request.url.path.startswith('/api/v1/gpsr/names/'):
            content['code'] = 'invalid_input'
        return JSONResponse(status_code=422, content=content)

    @application.exception_handler(HTTPException)
    async def name_http_error(request: Request, error: HTTPException) -> JSONResponse:
        if not request.url.path.startswith('/api/v1/gpsr/names/'):
            return JSONResponse(status_code=error.status_code, content={'detail': error.detail},
                                headers=error.headers)
        detail = str(error.detail)
        code = {
            401: 'auth_required',
            403: 'entitlement_required',
            409: 'request_conflict',
            429: 'quota_exhausted' if '额度' in detail else 'rate_limited',
            502: 'model_unavailable',
            504: 'model_timeout',
        }.get(error.status_code, 'service_unavailable')
        if error.status_code == 409 and '待核实' in detail:
            code = 'result_pending_review'
        return JSONResponse(status_code=error.status_code, content={'code': code, 'detail': detail},
                            headers=error.headers)

    @application.get('/health')
    async def health() -> dict[str, str]:
        return {'status': 'ok'}

    @application.post('/api/v1/gpsr/names/refine')
    async def refine(payload: RefineRequest, request: Request) -> RefinedName:
        await limit_name_request(request, 'refine', limit=5)
        return await run_model('提炼', request.app.state.name_model.refine(payload), request.app.state.operation_logger)

    @application.post('/api/v1/gpsr/names/translate', response_model=TranslatedNames)
    async def translate(payload: TranslateRequest, request: Request,
                        request_id: str = Header(alias='Idempotency-Key', min_length=8, max_length=100),
                        user: User = Depends(get_current_user),
                        session: Session = Depends(get_database_session)) -> TranslatedNames:
        await limit_name_request(request, 'translate-ip', limit=30)
        await limit_name_request(request, 'translate-user', key=user.id, limit=10,
                                 enforce_system_limit=False)
        payload_hash = sha256(json.dumps(payload.model_dump(), sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        session.scalar(select(User.id).where(User.id == user.id).with_for_update())
        existing = session.scalar(select(QuotaLedger).where(QuotaLedger.request_id == request_id))
        if existing:
            if (existing.user_id != user.id or existing.entitlement_key != 'gpsr_translate'
                    or existing.units != 1 or existing.payload_hash != payload_hash):
                raise HTTPException(409, '请求标识已用于其他额度请求。')
            if existing.status == 'success':
                if existing.result:
                    return TranslatedNames.model_validate(existing.result)
                raise HTTPException(502, '原请求已核实并结算，但译文不可恢复，请重新创建翻译任务。')
            if existing.status == 'failed':
                raise HTTPException(502, '本次翻译已失败，请新建翻译任务重试。')
            raise HTTPException(409, '本次翻译结果待核实，请勿重复发起。')

        now = utc_now()
        _, entitlements = current_entitlements(session, user.id, now)
        definition = entitlements.get('gpsr_translate')
        if definition is None:
            raise HTTPException(403, '当前会员不包含三语翻译权益。')
        period_start, period_end = period_bounds(now)
        account = session.scalar(select(QuotaAccount).where(
            QuotaAccount.user_id == user.id, QuotaAccount.entitlement_key == 'gpsr_translate',
            QuotaAccount.period_start == period_start).with_for_update())
        if account is None:
            account = QuotaAccount(id=str(uuid4()), user_id=user.id, entitlement_key='gpsr_translate',
                period_start=period_start, period_end=period_end,
                allowance=int(definition.get('monthly_limit', 0)))
            session.add(account)
            session.flush()
        else:
            account.allowance = max(account.allowance, int(definition.get('monthly_limit', 0)))
        if account.allowance - account.reserved - account.consumed < 1:
            raise HTTPException(429, '本周期三语翻译额度已用完。')
        account.reserved += 1
        ledger = QuotaLedger(id=str(uuid4()), user_id=user.id, account_id=account.id,
            request_id=request_id, payload_hash=payload_hash, entitlement_key='gpsr_translate',
            units=1, status='reserved')
        session.add(ledger)
        try:
            session.commit()
        except IntegrityError:
            session.rollback()
            replay = session.scalar(select(QuotaLedger).where(QuotaLedger.request_id == request_id))
            if (replay and replay.user_id == user.id and replay.payload_hash == payload_hash
                    and replay.status == 'success' and replay.result):
                return TranslatedNames.model_validate(replay.result)
            raise HTTPException(409, '翻译任务已提交，请稍后查询原请求结果。') from None
        try:
            names = await request.app.state.name_model.translate(payload)
        except asyncio.CancelledError:
            finish_model_quota(session, ledger.id, 'pending_review')
            request.app.state.operation_logger.warning('品名翻译请求中断，额度已转为待核实。')
            raise
        except ModelError as error:
            quota_status = 'pending_review' if error.status in {502, 504} else 'failed'
            finish_model_quota(session, ledger.id, quota_status)
            request.app.state.operation_logger.warning('品名翻译失败，状态码 %d，额度状态 %s。',
                                                       error.status, quota_status)
            raise HTTPException(error.status, str(error)) from None
        finish_model_quota(session, ledger.id, 'success', names.model_dump())
        request.app.state.operation_logger.info('品名翻译完成，额度按一次用户任务结算。')
        return names

    return application


async def limit_name_request(request: Request, operation: str, *, limit: int,
                             key: str | None = None, enforce_system_limit: bool = True) -> None:
    limiter: SlidingWindowLimiter = request.app.state.name_limiter
    client_ip = request.headers.get('x-real-ip') or (request.client.host if request.client else 'unknown')
    if enforce_system_limit and not limiter.allow('system', 'all', limit=request.app.state.name_system_limit):
        raise HTTPException(503, '品名服务繁忙，请稍后重试。')
    if not limiter.allow(operation, key or client_ip, limit=limit):
        raise HTTPException(429, '品名服务请求过于频繁，请稍后重试。')


async def run_model(operation: str, result: Awaitable[NameResult], operation_logger: logging.Logger = logger) -> NameResult:
    started = perf_counter()
    try:
        names = await result
    except ModelError as error:
        operation_logger.warning('品名%s失败，状态码 %d，耗时 %.2f 秒。', operation, error.status, perf_counter() - started)
        raise HTTPException(error.status, str(error)) from None
    operation_logger.info('品名%s完成，状态码 200，耗时 %.2f 秒。', operation, perf_counter() - started)
    return names


app = create_app()
