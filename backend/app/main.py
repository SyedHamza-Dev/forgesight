from fastapi import FastAPI, Response, status

from app.db import database_is_up

app = FastAPI(title="ForgeSight API")


@app.get("/health")
def health(response: Response) -> dict[str, str]:
    if database_is_up():
        return {"status": "ok", "database": "ok"}
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "degraded", "database": "unavailable"}
