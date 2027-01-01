from typing import Literal
from uuid import UUID

from pydantic import Field, StrictInt

from app.schemas.health import Input


class MealIngredient(Input):
    food_id: StrictInt
    grams: float = Field(gt=0, le=1500, allow_inf_nan=False)


class NewCatalogMeal(Input):
    title: str = Field(min_length=2, max_length=120)
    slot: Literal["breakfast", "morning_snack", "lunch", "afternoon_snack", "dinner"]
    ingredients: list[MealIngredient] = Field(min_length=1, max_length=24)
    request_key: UUID
