from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Generic, Protocol, TypeVar


class HasId(Protocol):
    id: str


T = TypeVar("T", bound=HasId)


@dataclass(frozen=True)
class CursorPage(Generic[T]):
    items: list[T]
    next_cursor: str | None
    has_more: bool


def clamp_limit(limit: int, default: int = 50, max_limit: int = 100) -> int:
    if limit <= 0:
        return default
    return min(limit, max_limit)


def build_message_page(rows_desc: Sequence[T], limit: int) -> CursorPage[T]:
    """Convert rows fetched ORDER BY id DESC LIMIT limit+1 into chronological page."""
    has_more = len(rows_desc) > limit
    sliced = list(rows_desc[:limit])
    sliced.reverse()  # oldest -> newest for chat display
    next_cursor = sliced[0].id if has_more and sliced else None
    return CursorPage(items=sliced, next_cursor=next_cursor, has_more=has_more)
