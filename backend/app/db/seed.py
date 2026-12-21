from __future__ import annotations

import asyncio
import os
import secrets
from datetime import timedelta

from sqlalchemy import select

from app.core.permissions import DEFAULT_MEMBER_PERMISSIONS, Permission
from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import (
    AutomodConfig,
    Category,
    Channel,
    Friendship,
    Invite,
    MemberRole,
    Message,
    Role,
    Server,
    ServerEvent,
    ServerMember,
    SoundboardClip,
    User,
    UserBadge,
    UserProfile,
)
from app.db.session import AsyncSessionLocal, close_resources

SEED_USERS = [
    (
        "u_aarav",
        "aarav",
        "Aarav Mehta",
        "aarav@closestream.app",
        "amber",
        "Hosting Friday sci-fi night",
    ),
    ("u_mia", "mia", "Mia Chen", "mia@closestream.app", "coral", "Making popcorn"),
    (
        "u_kenji",
        "kenji",
        "Kenji Sato",
        "kenji@closestream.app",
        "magenta",
        "Queueing synthwave soundtracks",
    ),
    ("u_zoe", "zoe", "Zoe Alvarez", "zoe@closestream.app", "cream", "In the screening lounge"),
]


async def seed() -> None:
    seed_password = os.environ.get("SEED_DEFAULT_PASSWORD") or secrets.token_urlsafe(18)
    password_hash = hash_password(seed_password)

    async with AsyncSessionLocal() as db:
        # 1. Users & Profiles
        for uid, username, display_name, email, color, status_text in SEED_USERS:
            existing = await db.get(User, uid)
            if existing is None:
                db.add(
                    User(
                        id=uid,
                        username=username,
                        display_name=display_name,
                        email=email,
                        password_hash=password_hash,
                        avatar_url=f"/avatars/{username}.svg",
                        presence="online",
                        custom_status=status_text,
                    )
                )
                db.add(
                    UserProfile(
                        user_id=uid,
                        bio=f"CloseStream crew member — {display_name}",
                        name_color=color,
                    )
                )
                db.add(UserBadge(id=f"bdg_{uid}_wp", user_id=uid, badge_id="first-watch-party"))
        await db.flush()

        # 2. Friendships (complete crew circle)
        ids = [u[0] for u in SEED_USERS]
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                low, high = sorted((ids[i], ids[j]))
                exists = await db.scalar(
                    select(Friendship.id).where(
                        Friendship.user_low_id == low, Friendship.user_high_id == high
                    )
                )
                if not exists:
                    db.add(
                        Friendship(
                            id=f"fr_{low}_{high}",
                            user_low_id=low,
                            user_high_id=high,
                            initiator_id=low,
                            status="accepted",
                        )
                    )

        # 3. Default Server: Weekend Crew
        srv = await db.get(Server, "srv_weekend")
        if srv is None:
            db.add(
                Server(
                    id="srv_weekend",
                    name="Weekend Crew",
                    initials="WC",
                    description="Private late-night movie lounge and hangout for close friends.",
                    category="Movies",
                    tags=["movies", "late-night", "watch-party"],
                    is_public=True,
                    owner_id="u_aarav",
                    xp_enabled=True,
                    boost_count=2,
                    boosters=["u_aarav", "u_mia"],
                    collapsed_categories=[],
                    accepted_rules_user_ids=ids,
                )
            )
            db.add(AutomodConfig(server_id="srv_weekend", enabled=False))

            db.add_all(
                [
                    Role(
                        id="rol_wc_everyone",
                        server_id="srv_weekend",
                        name="@everyone",
                        color="#B8A9C9",
                        permissions=int(DEFAULT_MEMBER_PERMISSIONS),
                        position=0,
                        is_default=True,
                        is_owner=False,
                    ),
                    Role(
                        id="rol_wc_mod",
                        server_id="srv_weekend",
                        name="Host",
                        color="#FF6B6B",
                        permissions=int(
                            DEFAULT_MEMBER_PERMISSIONS
                            | Permission.MANAGE_EVENTS
                            | Permission.MANAGE_MESSAGES
                            | Permission.MODERATE_MEMBERS
                            | Permission.VIEW_AUDIT_LOG
                        ),
                        position=50,
                        is_default=False,
                        is_owner=False,
                    ),
                    Role(
                        id="rol_wc_owner",
                        server_id="srv_weekend",
                        name="Owner",
                        color="#FFB347",
                        permissions=int(Permission.ADMINISTRATOR),
                        position=100,
                        is_default=False,
                        is_owner=True,
                    ),
                ]
            )

            db.add_all(
                [
                    Category(
                        id="cat_wc_text", server_id="srv_weekend", name="Text Channels", position=0
                    ),
                    Category(
                        id="cat_wc_voice", server_id="srv_weekend", name="Voice Rooms", position=1
                    ),
                ]
            )

            db.add_all(
                [
                    Channel(
                        id="ch_wc_general",
                        server_id="srv_weekend",
                        category_id="cat_wc_text",
                        category_name="Text Channels",
                        name="general",
                        type="text",
                        topic="Everyday crew chatter",
                        position=0,
                    ),
                    Channel(
                        id="ch_wc_movie",
                        server_id="srv_weekend",
                        category_id="cat_wc_text",
                        category_name="Text Channels",
                        name="movie-night",
                        type="text",
                        topic="Pick tonight's feature and drop timestamps",
                        position=1,
                    ),
                    Channel(
                        id="ch_wc_late",
                        server_id="srv_weekend",
                        category_id="cat_wc_text",
                        category_name="Text Channels",
                        name="late-night-talks",
                        type="text",
                        topic="After-credits debates and playlists",
                        position=2,
                    ),
                    Channel(
                        id="ch_wc_voice",
                        server_id="srv_weekend",
                        category_id="cat_wc_voice",
                        category_name="Voice Rooms",
                        name="Voice Lounge",
                        type="voice",
                        topic="Synced watch parties and hangout room",
                        position=3,
                    ),
                ]
            )

            for uid in ids:
                db.add(ServerMember(server_id="srv_weekend", user_id=uid))
                db.add(MemberRole(server_id="srv_weekend", user_id=uid, role_id="rol_wc_everyone"))
            db.add(MemberRole(server_id="srv_weekend", user_id="u_aarav", role_id="rol_wc_owner"))
            db.add(MemberRole(server_id="srv_weekend", user_id="u_mia", role_id="rol_wc_mod"))

            db.add(
                Invite(
                    code="WEEKEND1",
                    server_id="srv_weekend",
                    created_by="u_aarav",
                    expires_label="never",
                    expires_at=None,
                    max_uses=None,
                    uses=4,
                    revoked=False,
                )
            )

            db.add_all(
                [
                    SoundboardClip(
                        id="sb_wc_popcorn",
                        server_id="srv_weekend",
                        name="Popcorn",
                        emoji="🍿",
                        cue_id="popcorn",
                        uploaded_by="u_aarav",
                    ),
                    SoundboardClip(
                        id="sb_wc_applause",
                        server_id="srv_weekend",
                        name="Applause",
                        emoji="👏",
                        cue_id="applause",
                        uploaded_by="u_mia",
                    ),
                    SoundboardClip(
                        id="sb_wc_rimshot",
                        server_id="srv_weekend",
                        name="Rimshot",
                        emoji="🥁",
                        cue_id="rimshot",
                        uploaded_by="u_kenji",
                    ),
                ]
            )

            db.add_all(
                [
                    Message(
                        id="01JSEED0000000000000000001",
                        channel_id="ch_wc_general",
                        author_id="u_aarav",
                        content=(
                            "Welcome to Weekend Crew! Grab a seat in Voice Lounge "
                            "whenever you're ready."
                        ),
                    ),
                    Message(
                        id="01JSEED0000000000000000002",
                        channel_id="ch_wc_movie",
                        author_id="u_mia",
                        content=(
                            "Friday screening starts at 9pm — drop your top picks in the queue!"
                        ),
                    ),
                    Message(
                        id="01JSEED0000000000000000003",
                        channel_id="ch_wc_late",
                        author_id="u_kenji",
                        content="Still thinking about that third-act twist.",
                    ),
                ]
            )

            db.add(
                ServerEvent(
                    id="evt_wc_friday",
                    server_id="srv_weekend",
                    title="Friday Night Screening",
                    description="Synced watch party with the crew. Bring snacks!",
                    source_type="featured",
                    start_at=utcnow() + timedelta(days=2),
                    created_by="u_aarav",
                )
            )

        await db.commit()

    print("Seed complete: users Aarav, Mia, Kenji, Zoe + server 'Weekend Crew'.")
    if not os.environ.get("SEED_DEFAULT_PASSWORD"):
        print("Note: set SEED_DEFAULT_PASSWORD in env for a repeatable local dev password.")
    await close_resources()


if __name__ == "__main__":
    asyncio.run(seed())
