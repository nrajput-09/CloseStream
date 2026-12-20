from __future__ import annotations

import re
from pathlib import Path

from app.main import app

API_DOC_PATH = Path(__file__).resolve().parents[2] / "docs" / "API.md"
_ROUTE_HEADING_RE = re.compile(r"^###\s+`(GET|POST|PUT|PATCH|DELETE)\s+(/[^`\s?]+)", re.MULTILINE)


def _normalize_path(path: str) -> str:
    return re.sub(r"\{[^}]+\}|:[a-zA-Z0-9_]+", "{}", path.rstrip("/") or "/")


def test_openapi_covers_every_documented_rest_endpoint() -> None:
    doc = API_DOC_PATH.read_text(encoding="utf-8")
    documented: set[tuple[str, str]] = {
        (method.lower(), _normalize_path(path))
        for method, path in _ROUTE_HEADING_RE.findall(doc)
    }
    schema = app.openapi()
    implemented: set[tuple[str, str]] = set()
    for path, methods in schema.get("paths", {}).items():
        norm = _normalize_path(path)
        for method in methods:
            if method.lower() in {"get", "post", "put", "patch", "delete"}:
                implemented.add((method.lower(), norm))

    missing = sorted(documented - implemented)
    assert not missing, f"Documented endpoints missing from OpenAPI: {missing}"
