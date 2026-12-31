import uuid

from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.db import database_is_up
from app.modules.alerts import api as alerts_api
from app.modules.audit import api as audit_api
from app.modules.detection import api as detection_api
from app.modules.identity import admin_api
from app.modules.identity import api as identity_api
from app.modules.identity.api import Database
from app.modules.identity.permissions import PermissionDenied
from app.modules.investigations import api as investigations_api
from app.modules.knowledge import api as knowledge_api
from app.modules.overview import api as overview_api
from app.modules.telemetry import api as telemetry_api
from app.modules.telemetry import machines_api, queries
from app.modules.tickets import api as tickets_api

# Largest request body accepted for ingestion (a full batch of 1,000 events is about 600 KB).
MAX_INGEST_BODY = 2 * 1024 * 1024

app = FastAPI(title="ForgeSight API")
app.include_router(identity_api.router)
app.include_router(admin_api.router)
app.include_router(audit_api.router)
app.include_router(telemetry_api.router)
app.include_router(overview_api.router)
app.include_router(machines_api.router)
app.include_router(detection_api.router)
app.include_router(alerts_api.router)
app.include_router(knowledge_api.router)
app.include_router(investigations_api.router)
app.include_router(tickets_api.router)


@app.middleware("http")
async def limit_ingest_body(request: Request, call_next):
    # Checked before the body is read. The server reads exactly Content-Length bytes.
    if request.url.path.startswith("/ingest") and request.method == "POST":
        length = request.headers.get("content-length")
        if length is None or not length.isdigit():
            return JSONResponse({"detail": "Content-Length is required."}, status_code=411)
        if int(length) > MAX_INGEST_BODY:
            return JSONResponse({"detail": "Request body is too large."}, status_code=413)
    return await call_next(request)


@app.exception_handler(PermissionDenied)
def permission_denied(request: Request, error: PermissionDenied) -> JSONResponse:
    return JSONResponse({"detail": "You do not have permission to do this."}, status_code=403)


@app.middleware("http")
async def add_request_id(request: Request, call_next):
    request.state.request_id = uuid.uuid4().hex
    response = await call_next(request)
    response.headers["X-Request-ID"] = request.state.request_id
    return response


@app.exception_handler(RequestValidationError)
def validation_error(request: Request, error: RequestValidationError) -> JSONResponse:
    # The default response repeats the submitted values, which can include a password.
    details = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in error.errors()]
    return JSONResponse({"detail": details}, status_code=422)


@app.get("/health")
def health(response: Response, db: Database) -> dict[str, str | int | None]:
    if not database_is_up():
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "degraded", "database": "unavailable"}
    # Events waiting for the worker, and when it last ran: a growing inbox with an old
    # last run means the worker is not running. Detection is the worker's mode:
    # rules_and_isolation_forest, rules_only or off.
    pipeline = queries.pipeline_state(db)
    last_run = pipeline.worker_last_run_at
    return {
        "status": "ok",
        "database": "ok",
        "inbox_pending": pipeline.inbox_pending,
        "worker_last_run_at": last_run.isoformat() if last_run else None,
        "detection": pipeline.detection,
    }
