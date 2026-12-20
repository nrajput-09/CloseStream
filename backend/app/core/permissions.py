from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from enum import IntFlag


class Permission(IntFlag):
    ADMINISTRATOR = 1 << 0
    MANAGE_SERVER = 1 << 1
    MANAGE_ROLES = 1 << 2
    MANAGE_CHANNELS = 1 << 3
    VIEW_CHANNEL = 1 << 4
    SEND_MESSAGES = 1 << 5
    CONNECT_VOICE = 1 << 6
    MANAGE_EVENTS = 1 << 7
    MANAGE_EMOJIS = 1 << 8
    USE_SOUNDBOARD = 1 << 9
    MODERATE_MEMBERS = 1 << 10
    VIEW_AUDIT_LOG = 1 << 11
    MANAGE_MESSAGES = 1 << 12
    MENTION_EVERYONE = 1 << 13
    ADD_REACTIONS = 1 << 14
    ATTACH_FILES = 1 << 15
    SPEAK_IN_STAGE = 1 << 16


ALL_PERMISSIONS_MASK: int = 0
for _p in Permission:
    ALL_PERMISSIONS_MASK |= int(_p)

DEFAULT_MEMBER_PERMISSIONS: int = int(
    Permission.VIEW_CHANNEL
    | Permission.SEND_MESSAGES
    | Permission.CONNECT_VOICE
    | Permission.USE_SOUNDBOARD
    | Permission.MENTION_EVERYONE
    | Permission.ADD_REACTIONS
    | Permission.ATTACH_FILES
    | Permission.SPEAK_IN_STAGE
)


@dataclass(frozen=True)
class RoleSnap:
    id: str
    permissions: int
    position: int
    is_default: bool = False
    is_owner: bool = False


@dataclass(frozen=True)
class OverrideSnap:
    role_id: str
    allow: int
    deny: int


def compute_base_permissions(
    user_id: str,
    owner_id: str,
    member_role_ids: Iterable[str] | None,
    roles: Sequence[RoleSnap],
) -> int:
    if user_id == owner_id:
        return ALL_PERMISSIONS_MASK
    if member_role_ids is None:
        return 0

    assigned = set(member_role_ids)
    bits = 0
    for role in roles:
        if role.is_default or role.id in assigned:
            bits |= role.permissions

    if (bits & Permission.ADMINISTRATOR) != 0:
        return ALL_PERMISSIONS_MASK
    return bits


def compute_channel_permissions(
    user_id: str,
    owner_id: str,
    member_role_ids: Iterable[str] | None,
    roles: Sequence[RoleSnap],
    overrides: Sequence[OverrideSnap] | None = None,
) -> int:
    base = compute_base_permissions(user_id, owner_id, member_role_ids, roles)
    if (base & Permission.ADMINISTRATOR) != 0:
        return base
    if not overrides or member_role_ids is None:
        return base

    assigned = set(member_role_ids)
    perms = base

    default_role = next((r for r in roles if r.is_default), None)
    if default_role is not None:
        ev_ov = next((o for o in overrides if o.role_id == default_role.id), None)
        if ev_ov is not None:
            perms &= ~ev_ov.deny
            perms |= ev_ov.allow

    allow = 0
    deny = 0
    for ov in overrides:
        if ov.role_id in assigned:
            allow |= ov.allow
            deny |= ov.deny

    perms &= ~deny
    perms |= allow
    return perms


def has_permission(effective_bits: int, required: Permission) -> bool:
    if (effective_bits & Permission.ADMINISTRATOR) != 0:
        return True
    req_int = int(required)
    return (effective_bits & req_int) == req_int


def highest_role_position(
    user_id: str,
    owner_id: str,
    member_role_ids: Iterable[str],
    roles: Sequence[RoleSnap],
) -> int:
    if user_id == owner_id:
        return 1_000_000
    assigned = set(member_role_ids)
    positions = [r.position for r in roles if r.id in assigned]
    return max(positions, default=0)


def can_grant_permissions(holder_bits: int, requested_bits: int) -> bool:
    if (holder_bits & Permission.ADMINISTRATOR) != 0:
        return True
    return (requested_bits & ~holder_bits) == 0
