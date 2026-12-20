from __future__ import annotations

import re
from urllib.parse import urlparse

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_MENTION_RE = re.compile(r"(?:^|\s)@([a-zA-Z0-9._-]{1,32})")
_URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)


def sanitize_text(value: str, max_len: int = 4000, strip: bool = True) -> str:
    cleaned = _CONTROL_CHARS_RE.sub("", value)
    if strip:
        cleaned = cleaned.strip()
    return cleaned[:max_len]


def sanitize_url(value: str | None, max_len: int = 2048) -> str | None:
    if value is None:
        return None
    raw = _CONTROL_CHARS_RE.sub("", value).strip()
    if not raw:
        return None
    if raw.startswith("/"):
        # Reject protocol-relative redirects such as "//evil.example" or "/\\evil.example"
        if raw.startswith("//") or raw.startswith("/\\"):
            return None
        return raw[:max_len]
    parsed = urlparse(raw)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None
    return raw[:max_len]


def extract_mentions(content: str) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    for match in _MENTION_RE.finditer(content):
        token = match.group(1).lower()
        if token not in seen:
            seen.add(token)
            found.append(token)
    return found


def extract_first_url(content: str) -> str | None:
    match = _URL_RE.search(content)
    if not match:
        return None
    url = match.group(0).rstrip(".,);!?")
    return sanitize_url(url)


def extract_domain(url: str) -> str | None:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    return host or None


def make_initials(name: str) -> str:
    words = [w for w in name.strip().split() if w]
    if len(words) >= 2:
        return (words[0][0] + words[1][0]).upper()
    return (name.strip()[:2] or "CS").upper()
