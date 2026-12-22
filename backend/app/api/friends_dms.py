from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import or_, select

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.core.ids import new_id
from app.core.sanitize import sanitize_text, sanitize_url
from app.db.models import DMConversation, DMParticipant, Friendship, User
from app.deps import AuthDep, DbDep, RedisDep, enforce_rate_limit
from app.realtime.bus import bus
from app.schemas.social import (
    BlockUserBody,
    BlockUserResponse,
    CreateGroupDMRequest,
    DMConversationOut,
    FriendRequestOut,
    FriendsSnapshotOut,
    GetOrCreateDMRequest,
    MarkDMReadRequest,
    SendFriendRequestBody,
    UpdateGroupDMRequest,
)
from app.services.serializers import serialize_dm

router = APIRouter(tags=["friends", "dms"])


def _ordered_pair(a: str, b: str) -> tuple[str, str]:
    return (a, b) if a < b else (b, a)


@router.get("/friends", response_model=FriendsSnapshotOut)
async def get_friends(auth: AuthDep, db: DbDep) -> FriendsSnapshotOut:
    uid = auth.user.id
    rows = list(
        await db.scalars(
            select(Friendship).where(
                or_(Friendship.user_low_id == uid, Friendship.user_high_id == uid)
            )
        )
    )
    friend_ids: list[str] = []
    blocked_ids: list[str] = []
    requests: list[FriendRequestOut] = []
    for row in rows:
        other = row.user_high_id if row.user_low_id == uid else row.user_low_id
        if row.status == "accepted":
            friend_ids.append(other)
        elif row.status == "blocked" and row.initiator_id == uid:
            blocked_ids.append(other)
        elif row.status == "pending":
            to_id = other if row.initiator_id == uid else uid
            requests.append(
                FriendRequestOut(
                    id=row.id,
                    from_user_id=row.initiator_id,
                    to_user_id=to_id,
                    created_at=row.created_at.isoformat(),
                )
            )
    return FriendsSnapshotOut(
        friend_ids=friend_ids, requests=requests, blocked_ids=blocked_ids
    )


@router.post("/friends/request", response_model=FriendRequestOut, status_code=status.HTTP_201_CREATED)
async def send_friend_request(
    body: SendFriendRequestBody, auth: AuthDep, db: DbDep, redis: RedisDep
) -> FriendRequestOut:
    await enforce_rate_limit(redis, f"rl:fr_req:{auth.user.id}", limit=20, window_sec=300)
    target = await db.scalar(
        select(User).where(
            User.username == body.username.strip().lower(), User.is_deleted.is_(False)
        )
    )
    if not target:
        raise NotFoundError("User not found")
    if target.id == auth.user.id:
        raise BadRequestError("You cannot add yourself as a friend")

    low, high = _ordered_pair(auth.user.id, target.id)
    existing = await db.scalar(
        select(Friendship).where(
            Friendship.user_low_id == low, Friendship.user_high_id == high
        )
    )
    if existing:
        if existing.status == "blocked":
            raise ForbiddenError("Unable to send friend request")
        if existing.status == "accepted":
            raise BadRequestError("Already friends")
        return FriendRequestOut(
            id=existing.id,
            from_user_id=existing.initiator_id,
            to_user_id=target.id if existing.initiator_id == auth.user.id else auth.user.id,
            created_at=existing.created_at.isoformat(),
        )

    row = Friendship(
        id=new_id("fr"),
        user_low_id=low,
        user_high_id=high,
        initiator_id=auth.user.id,
        status="pending",
    )
    db.add(row)
    await db.commit()
    for uid in (auth.user.id, target.id):
        await bus.publish_user(uid, "friend.sync", {})
    return FriendRequestOut(
        id=row.id,
        from_user_id=auth.user.id,
        to_user_id=target.id,
        created_at=row.created_at.isoformat(),
    )


@router.post("/friends/accept/{request_id}", status_code=status.HTTP_200_OK)
async def accept_friend_request(request_id: str, auth: AuthDep, db: DbDep) -> dict[str, str]:
    row = await db.get(Friendship, request_id)
    if not row or auth.user.id not in (row.user_low_id, row.user_high_id):
        raise NotFoundError("Friend request not found")
    if row.initiator_id == auth.user.id:
        raise BadRequestError("Cannot accept your own friend request")
    if row.status != "pending":
        raise BadRequestError("Friend request is no longer pending")
    row.status = "accepted"
    await db.commit()
    for uid in (row.user_low_id, row.user_high_id):
        await bus.publish_user(uid, "friend.sync", {})
    return {"detail": "Friend request accepted"}


@router.delete("/friends/{identifier}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_friend_or_request(identifier: str, auth: AuthDep, db: DbDep) -> Response:
    uid = auth.user.id
    row = await db.get(Friendship, identifier)
    if row is None:
        low, high = _ordered_pair(uid, identifier)
        row = await db.scalar(
            select(Friendship).where(
                Friendship.user_low_id == low, Friendship.user_high_id == high
            )
        )
    if row is None or uid not in (row.user_low_id, row.user_high_id):
        raise NotFoundError("Friend or request not found")
    if row.status == "blocked" and row.initiator_id != uid:
        raise ForbiddenError("Cannot remove another user's block")
    participants = (row.user_low_id, row.user_high_id)
    await db.delete(row)
    await db.commit()
    for participant in participants:
        await bus.publish_user(participant, "friend.sync", {})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/friends/block/{target_user_id}", response_model=BlockUserResponse)
async def block_user(
    target_user_id: str, body: BlockUserBody, auth: AuthDep, db: DbDep
) -> BlockUserResponse:
    if target_user_id == auth.user.id:
        raise BadRequestError("Cannot block yourself")
    low, high = _ordered_pair(auth.user.id, target_user_id)
    existing = await db.scalar(
        select(Friendship).where(
            Friendship.user_low_id == low, Friendship.user_high_id == high
        )
    )
    if body.unblock:
        if existing and existing.status == "blocked" and existing.initiator_id == auth.user.id:
            await db.delete(existing)
            await db.commit()
            for uid in (low, high):
                await bus.publish_user(uid, "friend.sync", {})
        return BlockUserResponse(blocked=False)

    if existing:
        if existing.status == "blocked" and existing.initiator_id != auth.user.id:
            # Do not transfer ownership of the other user's block record
            return BlockUserResponse(blocked=True)
        existing.status = "blocked"
        existing.initiator_id = auth.user.id
    else:
        db.add(
            Friendship(
                id=new_id("fr"),
                user_low_id=low,
                user_high_id=high,
                initiator_id=auth.user.id,
                status="blocked",
            )
        )
    await db.commit()
    for uid in (low, high):
        await bus.publish_user(uid, "friend.sync", {})
    return BlockUserResponse(blocked=True)


@router.get("/dms", response_model=list[DMConversationOut])
async def list_dms(auth: AuthDep, db: DbDep) -> list[DMConversationOut]:
    conv_ids = list(
        await db.scalars(
            select(DMParticipant.conversation_id).where(DMParticipant.user_id == auth.user.id)
        )
    )
    if not conv_ids:
        return []
    convs = list(
        await db.scalars(
            select(DMConversation)
            .where(DMConversation.id.in_(conv_ids))
            .order_by(DMConversation.last_message_at.desc())
        )
    )
    return [await serialize_dm(db, c) for c in convs]


@router.post("/dms", response_model=DMConversationOut)
async def get_or_create_dm(
    body: GetOrCreateDMRequest, auth: AuthDep, db: DbDep
) -> DMConversationOut:
    if body.recipient_id == auth.user.id:
        raise BadRequestError("Cannot open a DM with yourself")
    target = await db.get(User, body.recipient_id)
    if not target or target.is_deleted:
        raise NotFoundError("Recipient not found")

    low, high = _ordered_pair(auth.user.id, target.id)
    block_row = await db.scalar(
        select(Friendship).where(
            Friendship.user_low_id == low,
            Friendship.user_high_id == high,
            Friendship.status == "blocked",
        )
    )
    if block_row is not None:
        raise ForbiddenError("Cannot start a direct message with this user")

    pair_key = f"{low}:{high}"
    existing = await db.scalar(
        select(DMConversation).where(DMConversation.direct_pair_key == pair_key)
    )
    if existing:
        return await serialize_dm(db, existing)

    dm = DMConversation(id=new_id("dm"), is_group=False, direct_pair_key=pair_key)
    db.add(dm)
    db.add(DMParticipant(conversation_id=dm.id, user_id=auth.user.id))
    db.add(DMParticipant(conversation_id=dm.id, user_id=target.id))
    await db.commit()
    for uid in (auth.user.id, target.id):
        await bus.publish_user(uid, "dm.sync", {"conversationId": dm.id})
    return await serialize_dm(db, dm)


@router.post("/dms/group", response_model=DMConversationOut, status_code=status.HTTP_201_CREATED)
async def create_group_dm(
    body: CreateGroupDMRequest, auth: AuthDep, db: DbDep
) -> DMConversationOut:
    participants = {auth.user.id, *body.participant_ids}
    if len(participants) > 10:
        raise BadRequestError("Group DMs support up to 10 participants")

    other_ids = participants - {auth.user.id}
    if other_ids:
        found_users = set(
            await db.scalars(
                select(User.id).where(User.id.in_(other_ids), User.is_deleted.is_(False))
            )
        )
        if found_users != other_ids:
            raise NotFoundError("One or more participants were not found")
        for oid in other_ids:
            low, high = _ordered_pair(auth.user.id, oid)
            blocked = await db.scalar(
                select(Friendship.id).where(
                    Friendship.user_low_id == low,
                    Friendship.user_high_id == high,
                    Friendship.status == "blocked",
                )
            )
            if blocked is not None:
                raise ForbiddenError("Cannot add a blocked user to a group DM")

    dm = DMConversation(
        id=new_id("gdm"),
        is_group=True,
        name=sanitize_text(body.name, max_len=80),
        icon_url=sanitize_url(body.icon_url),
        owner_id=auth.user.id,
    )
    db.add(dm)
    for uid in participants:
        db.add(DMParticipant(conversation_id=dm.id, user_id=uid))
    await db.commit()
    for uid in participants:
        await bus.publish_user(uid, "dm.sync", {"conversationId": dm.id})
    return await serialize_dm(db, dm)


@router.patch("/dms/{conversation_id}", response_model=DMConversationOut | None)
async def update_group_dm(
    conversation_id: str, body: UpdateGroupDMRequest, auth: AuthDep, db: DbDep
) -> DMConversationOut | None:
    dm = await db.get(DMConversation, conversation_id)
    if not dm or not dm.is_group:
        raise NotFoundError("Group DM not found")
    me_part = await db.get(DMParticipant, (dm.id, auth.user.id))
    if not me_part:
        raise ForbiddenError("You are not a participant in this group DM")

    if body.leave:
        await db.delete(me_part)
        await db.commit()
        await bus.publish_user(auth.user.id, "dm.sync", {"conversationId": dm.id})
        await bus.publish_dm(dm.id, "dm.sync", {"conversationId": dm.id})
        return None

    if body.name is not None:
        dm.name = sanitize_text(body.name, max_len=80)
    if body.add_user_id:
        target_user = await db.get(User, body.add_user_id)
        if not target_user or target_user.is_deleted:
            raise NotFoundError("User not found")
        low, high = _ordered_pair(auth.user.id, target_user.id)
        blocked = await db.scalar(
            select(Friendship.id).where(
                Friendship.user_low_id == low,
                Friendship.user_high_id == high,
                Friendship.status == "blocked",
            )
        )
        if blocked is not None:
            raise ForbiddenError("Cannot add this user to the group DM")
        count = len(
            list(
                await db.scalars(
                    select(DMParticipant.user_id).where(DMParticipant.conversation_id == dm.id)
                )
            )
        )
        if count >= 10:
            raise BadRequestError("Group DM has reached the 10-participant limit")
        existing = await db.get(DMParticipant, (dm.id, body.add_user_id))
        if not existing:
            db.add(DMParticipant(conversation_id=dm.id, user_id=body.add_user_id))
    if body.remove_user_id:
        if dm.owner_id != auth.user.id:
            raise ForbiddenError("Only the group DM owner can remove members")
        target = await db.get(DMParticipant, (dm.id, body.remove_user_id))
        if target:
            await db.delete(target)

    await db.commit()
    if body.add_user_id:
        await bus.publish_user(body.add_user_id, "dm.sync", {"conversationId": dm.id})
    if body.remove_user_id:
        await bus.publish_user(body.remove_user_id, "dm.sync", {"conversationId": dm.id})
    await bus.publish_dm(dm.id, "dm.sync", {"conversationId": dm.id})
    return await serialize_dm(db, dm)


@router.post("/dms/{conversation_id}/read", response_model=DMConversationOut | None)
async def mark_dm_read(
    conversation_id: str, body: MarkDMReadRequest, auth: AuthDep, db: DbDep
) -> DMConversationOut | None:
    from app.db.models import Message

    dm = await db.get(DMConversation, conversation_id)
    if not dm:
        return None
    part = await db.get(DMParticipant, (dm.id, auth.user.id))
    if not part:
        raise ForbiddenError("Not a participant in this conversation")
    msg = await db.get(Message, body.message_id)
    if msg is not None and msg.channel_id != dm.id:
        raise BadRequestError("Message does not belong to this conversation")
    part.last_read_message_id = body.message_id
    await db.commit()
    await bus.publish_dm(
        dm.id,
        "dm.read",
        {"conversationId": dm.id, "userId": auth.user.id, "messageId": body.message_id},
    )
    return await serialize_dm(db, dm)
