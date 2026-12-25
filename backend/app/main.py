import uuid

from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.db import database_is_up
from app.modules.audit import api as audit_api
from app.modules.identity import admin_api
from app.modules.identity import api as identity_api
from app.modules.identity.permissions import PermissionDenied

app = FastAPI(title="ForgeSight API")
app.include_router(identity_api.router)
app.include_router(admin_api.router)
app.include_router(audit_api.router)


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
def health(response: Response) -> dict[str, str]:
    if database_is_up():
        return {"status": "ok", "database": "ok"}
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "degraded", "database": "unavailable"}
