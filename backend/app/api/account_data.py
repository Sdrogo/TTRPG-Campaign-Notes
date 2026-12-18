"""The caller's personal data (spec 31, GDPR): a download of everything the
app keeps about them (right of access and portability, art. 15 and 20) and
the deletion of their account (right to erasure, art. 17). Like the rest of
`/account`, both act on the caller only."""

import uuid
from collections import defaultdict
from datetime import UTC, datetime

from fastapi import APIRouter, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import visible_documents
from app.api.errors import translated_error
from app.api.rooms import purge_room
from app.auth.dependencies import CurrentUserDep
from app.db import (
    account_repo,
    api_keys_repo,
    auth_repo,
    bookmarks_repo,
    clocks_repo,
    documents_repo,
    friends_repo,
    relationship_maps_repo,
    rooms_repo,
    session_zero_ddi_repo,
    session_zero_polls_repo,
    session_zero_questions_repo,
    session_zero_repo,
    storage,
    storage_cleanup,
    users_repo,
)
from app.db.models import UserRow
from app.db.session import SessionDep
from app.domain.account import (
    DeletionNotConfirmedError,
    SuccessorNeededError,
    ensure_confirmed,
    plan_account_erasure,
)
from app.domain.bookmarks import Bookmark, in_display_order, in_group_order
from app.domain.friends import view_for
from app.domain.models import Document, Friendship, Membership
from app.domain.relationship_maps import RelationshipMap, is_map_visible
from app.domain.sorting import natural_key
from app.i18n.dependencies import LocaleDep

router = APIRouter(prefix="/account", tags=["account"])

# Bumped when a field changes meaning or goes away, so a reader of an old
# download can tell.
EXPORT_FORMAT_VERSION = 1


class ExportedProfile(BaseModel):
    """The profile as stored, with the email from the sign-in account."""

    user_id: uuid.UUID
    email: str | None
    display_name: str | None
    pronouns: str | None
    bio: str | None
    avatar_url: str | None
    color_palette: str | None
    document_layout: str | None
    created_at: datetime | None


class ExportedRoom(BaseModel):
    """A Room the user belongs to, and their place in it."""

    room_id: uuid.UUID
    name: str
    game_system: str | None
    role: str
    is_admin: bool


class ExportedDocument(BaseModel):
    """A Document the user created, owns or plays, among those they see."""

    room_id: uuid.UUID
    document_id: uuid.UUID
    name: str
    created_by_you: bool
    owner: bool
    your_character: bool


class ExportedComment(BaseModel):
    """A Comment the user wrote. `document_name` only when they still see the
    Document; the body keeps mentions as stored tokens."""

    room_id: uuid.UUID | None
    document_id: uuid.UUID
    document_name: str | None
    comment_id: uuid.UUID
    parent_id: uuid.UUID | None
    body: str
    visibility: str
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None


class ExportedReaction(BaseModel):
    """An emoji the user put on a Comment."""

    document_id: uuid.UUID
    comment_id: uuid.UUID
    emoji: str


class ExportedUpload(BaseModel):
    """An image or PDF Attachment the user added. Metadata only: the files
    themselves stay downloadable from the Document while it exists."""

    kind: str
    document_id: uuid.UUID
    comment_id: uuid.UUID | None
    name: str | None
    size_bytes: int | None
    content_type: str | None
    created_at: datetime


class ExportedPostIt(BaseModel):
    """A Session 0 post-it the user wrote (spec 46), drafts and Lines &
    Veils copies included."""

    room_id: uuid.UUID
    body: str
    anonymous: bool
    published_at: datetime | None
    lines_veils_copy: bool
    created_at: datetime


class ExportedAnswer(BaseModel):
    """A Session 0 answer the user wrote (spec 47 Decision 14)."""

    room_id: uuid.UUID
    question: str
    body: str
    note_private: bool
    updated_at: datetime


class ExportedAcceptance(BaseModel):
    """A Session 0 DDI the user accepted (spec 47 Decision 14)."""

    room_id: uuid.UUID
    accepted_at: datetime


class ExportedVote(BaseModel):
    """A choice the user voted for in a Session 0 poll (spec 53 Decision
    11)."""

    room_id: uuid.UUID
    poll: str
    choice: str
    created_at: datetime


class ExportedClock(BaseModel):
    """A clock the user opened or proposed (spec 61 Decision 28)."""

    room_id: uuid.UUID
    name: str
    state: str
    created_at: datetime


class ExportedClockMark(BaseModel):
    """A mark the user made on a clock (spec 61 Decision 28)."""

    room_id: uuid.UUID
    clock: str
    delta: int
    note: str | None
    undone: bool
    created_at: datetime


class ExportedBookmarkGroup(BaseModel):
    """One of the user's bookmark groups in a Room (ticket #450)."""

    room_id: uuid.UUID
    group_id: uuid.UUID
    name: str


class ExportedBookmark(BaseModel):
    """A bookmark of the user's (ticket #450), only of a Document they see
    now (Invariant 1): a hidden one, a Master's spotlight included, would
    reveal that the Document exists (AC12, AC15). A map's bookmark (#467
    AC9) has `map_id` and `map_name` instead, only for a map they see."""

    room_id: uuid.UUID
    document_id: uuid.UUID | None
    document_name: str | None
    map_id: uuid.UUID | None = None
    map_name: str | None = None
    group_id: uuid.UUID | None
    in_spotlight: bool
    spotlighted_at: datetime | None
    created_at: datetime


class ExportedFriend(BaseModel):
    """A Friend or a pending request, as the user sees it in the app."""

    user_id: uuid.UUID
    display_name: str | None
    status: str
    since: datetime


class ExportedSignIn(BaseModel):
    """A provider account the user signs in with (ticket 73 step 3)."""

    provider: str
    email: str | None
    name: str | None
    created_at: datetime
    last_sign_in_at: datetime | None


class ExportedSession(BaseModel):
    """A browser the user signed in on, as the backend records it."""

    created_at: datetime
    expires_at: datetime
    signed_out_at: datetime | None
    user_agent: str | None


class ExportedApiKey(BaseModel):
    """A key for apps and bots the user made (ticket 89); never the key."""

    name: str
    prefix: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


class PersonalDataExport(BaseModel):
    """Everything the app keeps about the caller as a person. The Room
    content they see as a whole is in each Room's export (spec 23)."""

    format_version: int
    generated_at: datetime
    profile: ExportedProfile
    rooms: list[ExportedRoom]
    documents: list[ExportedDocument]
    comments: list[ExportedComment]
    reactions: list[ExportedReaction]
    uploads: list[ExportedUpload]
    post_its: list[ExportedPostIt]
    answers: list[ExportedAnswer]
    acceptances: list[ExportedAcceptance]
    votes: list[ExportedVote]
    clocks: list[ExportedClock]
    clock_marks: list[ExportedClockMark]
    bookmark_groups: list[ExportedBookmarkGroup]
    bookmarks: list[ExportedBookmark]
    friends: list[ExportedFriend]
    friend_code: str | None
    sign_ins: list[ExportedSignIn]
    sessions: list[ExportedSession]
    api_keys: list[ExportedApiKey]


class DeleteAccountRequest(BaseModel):
    """`confirmation` must be the fixed word `DELETE` (spec 31_1)."""

    confirmation: str


def _other(friendship: Friendship, user_id: uuid.UUID) -> uuid.UUID:
    """The other user of a Friendship row."""
    return friendship.user_high if friendship.user_low == user_id else friendship.user_low


async def _visible_bookmarked_maps(
    session: AsyncSession, bookmarks: list[Bookmark], by_room: dict[uuid.UUID, Membership]
) -> dict[uuid.UUID, RelationshipMap]:
    """The maps of the user's bookmarks that they see now, in a Room they
    are still in and the bookmark's own Room (Invariant 1; never a mention
    map, D-31). A member bookmarks a map once (`uq_bookmarks_user_map`)."""
    bookmark_room = {b.map_id: b.room_id for b in bookmarks if b.map_id is not None}
    map_ids = list(bookmark_room)
    maps = await relationship_maps_repo.get_maps_by_ids(session, map_ids)
    grants = await relationship_maps_repo.list_grants_for_maps(session, map_ids)
    return {
        m.id: m
        for m in maps
        if (member := by_room.get(m.room_id)) is not None
        and m.room_id == bookmark_room[m.id]
        and m.source_document_id is None
        and is_map_visible(m, member.user_id, member.role, grants.get(m.id, []))
    }


def _bookmark_shown(
    bookmark: Bookmark,
    visible: dict[uuid.UUID, Document],
    visible_maps: dict[uuid.UUID, RelationshipMap],
) -> bool:
    """A bookmark goes in the export when the user sees its Document of the
    bookmark's own Room (Invariant 1), or its map (`_visible_bookmarked_maps`
    already checks the map's Room)."""
    if bookmark.document_id is not None:
        document = visible.get(bookmark.document_id)
        return document is not None and document.room_id == bookmark.room_id
    return bookmark.map_id in visible_maps


@router.get("/export")
async def export_personal_data(
    current_user: CurrentUserDep, session: SessionDep
) -> PersonalDataExport:
    """Spec 31_2 (GDPR art. 15 and 20): the caller's personal data as JSON -
    profile, Rooms and roles, the Documents they created, own or play, every
    Comment they wrote, their reactions, uploads, Session 0 post-its, their
    bookmarks and bookmark groups (only of Documents and maps they see), Friends
    and friend code, and the provider accounts and browsers they sign in with.
    Document names are given only for Documents they still see
    (Invariant 1); their own Comments are always theirs to read (VR-02)."""
    user_id = uuid.UUID(current_user.id)
    profile = await users_repo.get_profile(session, user_id)
    row = await session.get(UserRow, user_id)
    avatar_urls = await storage.signed_urls([profile.avatar_path] if profile.avatar_path else [])

    memberships = await rooms_repo.list_rooms_for_user(session, user_id)
    by_room: dict[uuid.UUID, Membership] = {room.id: m for room, m in memberships}

    created_or_played = await account_repo.list_documents_created_or_played(session, user_id)
    owned_ids = await account_repo.list_owned_document_ids(session, user_id)
    comments = await account_repo.list_comments_by_author(session, user_id)
    reactions = await account_repo.list_reactions_by_user(session, user_id)
    files = await account_repo.list_files_uploaded_by(session, user_id)
    images = await account_repo.list_images_added_by(session, user_id)
    post_its = await session_zero_repo.list_cards_by_author(session, user_id)
    answers = await session_zero_questions_repo.list_answers_by_user(session, user_id)
    acceptances = await session_zero_ddi_repo.list_acceptances_by_user(session, user_id)
    votes = await session_zero_polls_repo.list_votes_by_user(session, user_id)
    clocks = await clocks_repo.list_clocks_by_creator(session, user_id)
    marks = await clocks_repo.list_marks_by_user(session, user_id)
    bookmarks, bookmark_groups = await bookmarks_repo.list_all_for_user(session, user_id)

    referenced = (
        {row.id for row in created_or_played}
        | owned_ids
        | {comment.document_id for comment in comments}
        | {bookmark.document_id for bookmark in bookmarks if bookmark.document_id is not None}
    )
    documents = await documents_repo.get_documents_by_ids(session, list(referenced))
    room_of = {document.id: document.room_id for document in documents}
    candidates: dict[uuid.UUID, list[Document]] = defaultdict(list)
    for document in documents:
        if document.room_id in by_room:
            candidates[document.room_id].append(document)
    visible = {
        document.id: document
        for room_id, docs in candidates.items()
        for document in await visible_documents(session, docs, by_room[room_id])
    }
    visible_maps = await _visible_bookmarked_maps(session, bookmarks, by_room)
    created_by = {row.id: row.created_by for row in created_or_played}
    played_by = {row.id: row.played_by for row in created_or_played}

    friendships = await friends_repo.list_for_user(session, user_id)
    friend_rows = [(f, view) for f in friendships if (view := view_for(f, user_id)) is not None]
    others = {_other(f, user_id) for f, _ in friend_rows}
    friend_profiles = await users_repo.get_profiles(session, others)
    code = await friends_repo.get_code(session, user_id)
    identities = await auth_repo.list_identities(session, user_id)
    sessions = await auth_repo.list_sessions(session, user_id)
    api_keys = await api_keys_repo.list_all(session, user_id)

    return PersonalDataExport(
        format_version=EXPORT_FORMAT_VERSION,
        generated_at=datetime.now(UTC),
        profile=ExportedProfile(
            user_id=user_id,
            email=profile.email or current_user.email,
            display_name=profile.display_name,
            pronouns=profile.pronouns,
            bio=profile.bio,
            avatar_url=avatar_urls.get(profile.avatar_path) if profile.avatar_path else None,
            color_palette=profile.color_palette,
            document_layout=profile.document_layout,
            created_at=row.created_at if row else None,
        ),
        rooms=[
            ExportedRoom(
                room_id=room.id,
                name=room.name,
                game_system=room.game_system,
                role=membership.role.value,
                is_admin=membership.is_admin,
            )
            for room, membership in sorted(memberships, key=lambda pair: natural_key(pair[0].name))
        ],
        documents=[
            ExportedDocument(
                room_id=document.room_id,
                document_id=document.id,
                name=document.name,
                created_by_you=created_by.get(document.id) == user_id,
                owner=document.id in owned_ids,
                your_character=played_by.get(document.id) == user_id,
            )
            for document in visible.values()
            if document.id in owned_ids or document.id in created_by
        ],
        comments=[
            ExportedComment(
                room_id=room_of.get(comment.document_id),
                document_id=comment.document_id,
                document_name=(
                    visible[comment.document_id].name if comment.document_id in visible else None
                ),
                comment_id=comment.id,
                parent_id=comment.parent_id,
                body=comment.body,
                visibility=comment.visibility.value,
                created_at=comment.created_at,
                updated_at=comment.updated_at,
                deleted_at=comment.deleted_at,
            )
            for comment in comments
        ],
        reactions=[
            ExportedReaction(document_id=document_id, comment_id=comment_id, emoji=emoji)
            for document_id, comment_id, emoji in reactions
        ],
        uploads=[
            ExportedUpload(
                kind="image",
                document_id=image.document_id,
                comment_id=image.post_id,
                name=None,
                size_bytes=None,
                content_type=None,
                created_at=image.created_at,
            )
            for image in images
        ]
        + [
            ExportedUpload(
                kind="file",
                document_id=file.document_id,
                comment_id=None,
                name=file.display_name,
                size_bytes=file.size_bytes,
                content_type=file.content_type,
                created_at=file.created_at,
            )
            for file in files
        ],
        post_its=[
            ExportedPostIt(
                room_id=card.room_id,
                body=card.body,
                anonymous=card.anonymous,
                published_at=card.published_at,
                lines_veils_copy=card.is_copy,
                created_at=card.created_at,
            )
            for card in post_its
        ],
        answers=[
            ExportedAnswer(
                room_id=room_id,
                question=question,
                body=answer.body,
                note_private=answer.note_private,
                updated_at=answer.updated_at,
            )
            for room_id, question, answer in answers
        ],
        acceptances=[
            ExportedAcceptance(room_id=room_id, accepted_at=acceptance.accepted_at)
            for room_id, acceptance in acceptances
        ],
        votes=[
            ExportedVote(room_id=room_id, poll=poll, choice=choice, created_at=created_at)
            for room_id, poll, choice, created_at in votes
        ],
        clocks=[
            ExportedClock(
                room_id=clock.room_id,
                name=clock.name,
                state=clock.state.value,
                created_at=clock.created_at,
            )
            for clock in clocks
        ],
        clock_marks=[
            ExportedClockMark(
                room_id=room_id,
                clock=name,
                delta=mark.delta,
                note=mark.note,
                undone=mark.undone_at is not None,
                created_at=mark.created_at,
            )
            for room_id, name, mark in marks
        ],
        bookmark_groups=[
            ExportedBookmarkGroup(room_id=group.room_id, group_id=group.id, name=group.name)
            for group in in_group_order(bookmark_groups)
        ],
        bookmarks=[
            ExportedBookmark(
                room_id=bookmark.room_id,
                document_id=bookmark.document_id,
                document_name=visible[bookmark.document_id].name if bookmark.document_id else None,
                map_id=bookmark.map_id,
                map_name=visible_maps[bookmark.map_id].name if bookmark.map_id else None,
                group_id=bookmark.group_id,
                in_spotlight=bookmark.spotlight,
                spotlighted_at=bookmark.spotlighted_at,
                created_at=bookmark.created_at,
            )
            for bookmark in in_display_order(bookmarks, bookmark_groups)
            if _bookmark_shown(bookmark, visible, visible_maps)
        ],
        friends=[
            ExportedFriend(
                user_id=_other(friendship, user_id),
                display_name=friend_profiles[_other(friendship, user_id)].display_name,
                status=view.value,
                since=friendship.responded_at or friendship.created_at,
            )
            for friendship, view in friend_rows
        ],
        friend_code=code.code if code else None,
        sign_ins=[
            ExportedSignIn(
                provider=identity.provider,
                email=identity.email,
                name=identity.name,
                created_at=identity.created_at,
                last_sign_in_at=identity.last_sign_in_at,
            )
            for identity in identities
        ],
        sessions=[
            ExportedSession(
                created_at=auth_session.created_at,
                expires_at=auth_session.expires_at,
                signed_out_at=auth_session.revoked_at,
                user_agent=auth_session.user_agent,
            )
            for auth_session in sessions
        ],
        api_keys=[
            ExportedApiKey(
                name=key.name,
                prefix=key.prefix,
                created_at=key.created_at,
                last_used_at=key.last_used_at,
                revoked_at=key.revoked_at,
            )
            for key in api_keys
        ],
    )


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    body: DeleteAccountRequest, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> None:
    """Spec 31_1 (GDPR art. 17): permanently deletes the caller's account.
    Rooms where they are the only member are deleted with everything in
    them; every other Room is left as a member leaves it (UC-19, audited),
    and what they wrote there stays, shown as an unknown user. Their
    profile, avatar, Friends, reactions, reads and grants are erased, then
    their sign-in account. 422 without the confirmation word; 409 naming
    the Rooms where they are the last Master or Administrator (D-16). 502
    if the sign-in account can't be deleted: the rest is already gone, and
    calling again finishes the job."""
    try:
        ensure_confirmed(body.confirmation)
    except DeletionNotConfirmedError as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc

    user_id = uuid.UUID(current_user.id)
    rooms = sorted(await rooms_repo.list_rooms_for_user(session, user_id), key=lambda p: p[0].id)
    # Locked in a fixed order, so two requests touching the same Rooms can't
    # deadlock, and before the memberships are read (as in `remove_member`).
    for room, _ in rooms:
        await rooms_repo.lock_room(session, room.id)
    memberships = {
        room.id: await rooms_repo.list_memberships(session, room.id) for room, _ in rooms
    }
    try:
        plan = plan_account_erasure(user_id, memberships, {room.id: room.name for room, _ in rooms})
    except SuccessorNeededError as exc:
        raise translated_error(status.HTTP_409_CONFLICT, exc, locale) from exc

    for room_id in plan.rooms_to_delete:
        await purge_room(session, room_id)
    for departure in plan.departures:
        await rooms_repo.delete_membership(session, departure.room_id, user_id)
        await documents_repo.clear_played_by_in_room(session, departure.room_id, user_id)
        await rooms_repo.insert_audit_log(session, departure)

    profile = await users_repo.get_profile(session, user_id, for_update=True)
    if profile.avatar_path is not None:
        await storage_cleanup.schedule_removal(session, [profile.avatar_path])
    # Also deletes their sign-in identities and sessions (ticket 73 step 3):
    # the cookie in their browser then opens nothing.
    await account_repo.erase_personal_rows(session, user_id)
