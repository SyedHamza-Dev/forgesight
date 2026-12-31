"""What the detectors learned as normal, for showing readings next to it."""

from fastapi import APIRouter
from pydantic import BaseModel

from app.modules.detection import model
from app.modules.identity.api import CurrentPrincipal

router = APIRouter(prefix="/detection", tags=["detection"])


class FebruaryOut(BaseModel):
    """February 2020 is the training month (docs/ml/evaluation-protocol.md)."""

    load_share_median: float
    load_share_high: float
    oil_max_high_c: float
    reservoirs_min_low_bar: float


@router.get("/february")
def february(principal: CurrentPrincipal) -> FebruaryOut | None:
    """February's reference values from the model in use, or null when it cannot be loaded.

    They describe the compressor type, not one machine, so every signed-in user may read them.
    """
    detectors = model.current()
    if detectors is None:
        return None
    return FebruaryOut.model_validate(detectors.february, from_attributes=True)
