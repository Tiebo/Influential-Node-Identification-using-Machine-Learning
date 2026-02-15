from __future__ import annotations

from numbers import Integral, Real
from typing import Any


def r4(value: float | int | None) -> float | None:
    if value is None:
        return None
    return round(float(value), 4)


def round_nested_floats(data: Any) -> Any:
    if isinstance(data, bool):
        return data
    if isinstance(data, Integral):
        return int(data)
    if isinstance(data, Real):
        return r4(float(data))
    if isinstance(data, list):
        return [round_nested_floats(x) for x in data]
    if isinstance(data, tuple):
        return tuple(round_nested_floats(x) for x in data)
    if isinstance(data, dict):
        return {k: round_nested_floats(v) for k, v in data.items()}
    return data
