import logging
import os
from collections.abc import Awaitable
from contextlib import asynccontextmanager
from time import perf_counter
from typing import TypeVar

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .auth.routes import router as admin_auth_router
from .auth.phone import router as account_auth_router
from .database import create_database_engine, create_session_factory
from .model import ModelError, NameModel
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
    cors_origins = settings.allowed_origins if settings else tuple(
        origin.strip().rstrip('/') for origin in os.getenv('CORS_ALLOWED_ORIGINS', '').split(',')
        if origin.strip())
    if cors_origins:
        application.add_middleware(CORSMiddleware, allow_origins=list(cors_origins),
                                   allow_credentials=True, allow_methods=['GET', 'POST', 'DELETE'],
                                   allow_headers=['Authorization', 'Content-Type', 'X-CSRF-Token'])

    @application.exception_handler(RequestValidationError)
    async def invalid_request(_request: Request, error: RequestValidationError) -> JSONResponse:
        # 校验错误只返回字段提示，避免 FastAPI 的默认响应回显商品原标题。
        language_error = any(item['loc'][-1:] == ('sourceLanguage',) for item in error.errors())
        return JSONResponse(status_code=422, content={
            'detail': '请确认并选择正确的原文语言。' if language_error else '品名请求格式或长度无效，请检查后重试。',
        })

    @application.get('/health')
    async def health() -> dict[str, str]:
        return {'status': 'ok'}

    @application.post('/api/v1/gpsr/names/refine')
    async def refine(payload: RefineRequest, request: Request) -> RefinedName:
        return await run_model('提炼', request.app.state.name_model.refine(payload), request.app.state.operation_logger)

    @application.post('/api/v1/gpsr/names/translate')
    async def translate(payload: TranslateRequest, request: Request) -> TranslatedNames:
        return await run_model('翻译', request.app.state.name_model.translate(payload), request.app.state.operation_logger)

    return application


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
