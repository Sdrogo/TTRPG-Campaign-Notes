"""Ticket 87: `PUT .../documents/{id}/full` saves the whole edit form - the
Document's fields and every Note the editor sees - all or nothing, in one
revision, and refuses a save started from an older state."""

import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AuditLogRow
from app.main import app


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@dataclass
class _Member:
    id: str
    headers: dict[str, str]


@dataclass
class _Room:
    id: str
    master: _Member
    owner: _Member
    reader: _Member
    friend: _Member

    def url(self, document_id: str) -> str:
        return f"/rooms/{self.id}/documents/{document_id}"


async def _member(
    client: AsyncClient, make_token: Callable[..., str], room_id: str | None, master: _Member | None
) -> _Member:
    user_id = str(uuid.uuid4())
    member = _Member(id=user_id, headers={"Authorization": f"Bearer {make_token(user_id)}"})
    if room_id and master:
        invite = (
            await client.post(
                f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=master.headers
            )
        ).json()
        await client.post(f"/invitations/{invite['code']}/accept", headers=member.headers)
    return member


async def _room(client: AsyncClient, make_token: Callable[..., str]) -> _Room:
    master = await _member(client, make_token, None, None)
    room = (await client.post("/rooms", json={"name": "Barovia"}, headers=master.headers)).json()
    return _Room(
        id=room["id"],
        master=master,
        owner=await _member(client, make_token, room["id"], master),
        reader=await _member(client, make_token, room["id"], master),
        friend=await _member(client, make_token, room["id"], master),
    )


async def _document(client: AsyncClient, room: _Room) -> str:
    response = await client.post(
        f"/rooms/{room.id}/documents",
        json={"name": "Castle Ravenloft", "description": "A castle.", "visibility": "room"},
        headers=room.owner.headers,
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _note(
    client: AsyncClient, room: _Room, document_id: str, author: _Member, **fields: object
) -> dict[str, object]:
    response = await client.post(
        f"{room.url(document_id)}/notes",
        json={"title": "Secret door", "description": "Behind the bookcase.", **fields},
        headers=author.headers,
    )
    assert response.status_code == 201, response.text
    body: dict[str, object] = response.json()
    return body


async def _detail(
    client: AsyncClient, room: _Room, document_id: str, viewer: _Member
) -> dict[str, Any]:
    response = await client.get(room.url(document_id), headers=viewer.headers)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _form(detail: dict[str, Any]) -> dict[str, Any]:
    """The form as it opens: every field and Note as the editor sees them."""
    return {
        "edit_token": detail["edit_token"],
        "name": detail["name"],
        "subtitle": detail["subtitle"],
        "description": detail["description"],
        "visibility": detail["visibility"],
        "tag_ids": detail["tag_ids"],
        "selective_user_ids": detail["selective_user_ids"],
        "notes": [
            {
                "id": note["id"],
                "title": note["title"],
                "description": note["description"],
                "visibility": note["visibility"],
                "selective_user_ids": note.get("selective_user_ids") or [],
                "relational_link": note["relational_link"],
            }
            for note in detail["notes"]
        ],
    }


async def _versions(client: AsyncClient, room: _Room, document_id: str) -> list[dict[str, Any]]:
    response = await client.get(f"{room.url(document_id)}/versions", headers=room.master.headers)
    assert response.status_code == 200, response.text
    body: list[dict[str, Any]] = response.json()
    return body


async def test_only_managers_get_an_edit_token(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)

    assert (await _detail(client, room, document_id, room.owner))["edit_token"]
    assert (await _detail(client, room, document_id, room.master))["edit_token"]
    assert (await _detail(client, room, document_id, room.reader))["edit_token"] is None


async def test_one_save_edits_creates_deletes_and_reorders_in_one_revision(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    await _note(client, room, document_id, room.owner, title="B")
    await _note(client, room, document_id, room.owner, title="C")
    history_before = await _versions(client, room, document_id)
    detail = await _detail(client, room, document_id, room.master)
    form = _form(detail)
    a, b, c = form["notes"]

    form["name"] = "  Castle Ravenloft, revised  "
    form["description"] = "A darker castle."
    b["title"] = "B, edited"
    b["description"] = "New text."
    form["notes"] = [
        {"title": "New", "description": "Fresh.", "visibility": "room"},
        b,
        a,
    ]  # C is deleted
    response = await client.put(
        f"{room.url(document_id)}/full", json=form, headers=room.master.headers
    )

    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["name"] == "Castle Ravenloft, revised"
    assert saved["description"] == "A darker castle."
    assert [n["title"] for n in saved["notes"]] == ["New", "B, edited", "A"]
    assert saved["notes"][1]["description"] == "New text."
    assert saved["edit_token"] != detail["edit_token"]
    assert c["id"] not in [n["id"] for n in saved["notes"]]
    # One save, one revision: the Master's first edit adds exactly one.
    assert len(await _versions(client, room, document_id)) == len(history_before) + 1


async def test_a_save_that_changes_nothing_succeeds_and_keeps_the_token(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(
        client,
        room,
        document_id,
        room.owner,
        visibility="selective",
        selective_user_ids=[room.friend.id],
    )
    detail = await _detail(client, room, document_id, room.owner)

    response = await client.put(
        f"{room.url(document_id)}/full", json=_form(detail), headers=room.owner.headers
    )

    assert response.status_code == 200, response.text
    assert response.json()["edit_token"] == detail["edit_token"]


async def test_a_stale_save_is_refused_and_changes_nothing(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    note = await _note(client, room, document_id, room.owner, title="A")
    form = _form(await _detail(client, room, document_id, room.owner))
    # Someone else saves the Note while the form is open.
    await client.patch(
        f"{room.url(document_id)}/notes/{note['id']}",
        json={"title": "Theirs"},
        headers=room.master.headers,
    )

    form["name"] = "Mine"
    response = await client.put(
        f"{room.url(document_id)}/full",
        json=form,
        headers={**room.owner.headers, "Accept-Language": "it"},
    )

    assert response.status_code == 409
    assert "salvato" in response.json()["detail"]
    after = await _detail(client, room, document_id, room.owner)
    assert after["name"] == "Castle Ravenloft"
    assert [n["title"] for n in after["notes"]] == ["Theirs"]


async def test_a_change_to_a_note_hidden_from_the_editor_is_no_conflict(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    a = await _note(client, room, document_id, room.owner, title="A")
    secret = await _note(client, room, document_id, room.master, title="GM", visibility="master")
    b = await _note(client, room, document_id, room.owner, title="B")
    form = _form(await _detail(client, room, document_id, room.owner))
    await client.patch(
        f"{room.url(document_id)}/notes/{secret['id']}",
        json={"description": "Changed in secret."},
        headers=room.master.headers,
    )

    form["notes"] = [form["notes"][1], form["notes"][0]]
    response = await client.put(
        f"{room.url(document_id)}/full", json=form, headers=room.owner.headers
    )

    assert response.status_code == 200, response.text
    assert [n["id"] for n in response.json()["notes"]] == [b["id"], a["id"]]
    # The hidden Note kept its slot and its text.
    master_view = await _detail(client, room, document_id, room.master)
    assert [n["title"] for n in master_view["notes"]] == ["B", "GM", "A"]
    assert master_view["notes"][1]["description"] == "Changed in secret."


async def test_a_hidden_note_cannot_be_named_or_listed_twice(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    secret = await _note(client, room, document_id, room.master, visibility="master")
    form = _form(await _detail(client, room, document_id, room.owner))
    url = f"{room.url(document_id)}/full"

    twice = {**form, "notes": form["notes"] * 2}
    hidden = {**form, "notes": [*form["notes"], {**form["notes"][0], "id": secret["id"]}]}

    for body in (twice, hidden):
        response = await client.put(url, json=body, headers=room.owner.headers)
        assert response.status_code == 422
    assert len((await _detail(client, room, document_id, room.master))["notes"]) == 2


async def test_one_bad_note_refuses_the_whole_save(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    # The request's transaction rolls back what was already written (the
    # name here); the shared test session can't show that, only the refusal.
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    await _note(client, room, document_id, room.owner, title="B")
    form = _form(await _detail(client, room, document_id, room.owner))

    form["name"] = "Changed"
    form["notes"] = [form["notes"][0], {**form["notes"][1], "title": "   "}]
    response = await client.put(
        f"{room.url(document_id)}/full", json=form, headers=room.owner.headers
    )

    assert response.status_code == 422


async def test_a_bad_field_or_grant_is_refused(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    form = _form(await _detail(client, room, document_id, room.owner))
    url = f"{room.url(document_id)}/full"
    outsider = str(uuid.uuid4())
    new_note = {"title": "N", "visibility": "selective", "selective_user_ids": [outsider]}

    for body in (
        {**form, "name": "  "},
        {**form, "subtitle": "x" * 121},
        {**form, "tag_ids": [outsider]},
        {**form, "notes": [*form["notes"], new_note]},
        {
            **form,
            "notes": [
                {**form["notes"][0], "visibility": "selective", "selective_user_ids": [outsider]}
            ],
        },
    ):
        response = await client.put(url, json=body, headers=room.owner.headers)
        assert response.status_code == 422, body


async def test_only_owners_and_the_master_can_save(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    form = _form(await _detail(client, room, document_id, room.owner))
    url = f"{room.url(document_id)}/full"

    assert (await client.put(url, json=form, headers=room.reader.headers)).status_code == 403
    stranger = await _member(client, make_token, None, None)
    assert (await client.put(url, json=form, headers=stranger.headers)).status_code in (403, 404)


async def test_a_visibility_change_in_the_form_is_audited(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    form = _form(await _detail(client, room, document_id, room.owner))

    form["visibility"] = "private"
    form["notes"][0]["visibility"] = "selective"
    form["notes"][0]["selective_user_ids"] = [room.friend.id]
    response = await client.put(
        f"{room.url(document_id)}/full", json=form, headers=room.owner.headers
    )

    assert response.status_code == 200, response.text
    rows = (
        (
            await db_session.execute(
                select(AuditLogRow).where(AuditLogRow.room_id == uuid.UUID(room.id))
            )
        )
        .scalars()
        .all()
    )
    assert len(rows) >= 2
    assert response.json()["notes"][0]["selective_user_ids"] == [room.friend.id]


async def test_the_note_cap_counts_after_deletions(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    from app.domain.notes import MAX_NOTES_PER_DOCUMENT

    room = await _room(client, make_token)
    document_id = await _document(client, room)
    for index in range(MAX_NOTES_PER_DOCUMENT):
        await _note(client, room, document_id, room.owner, title=f"N{index}")
    form = _form(await _detail(client, room, document_id, room.owner))
    url = f"{room.url(document_id)}/full"
    extra = {"title": "Extra", "visibility": "room"}

    full = {**form, "notes": [*form["notes"], extra]}
    assert (await client.put(url, json=full, headers=room.owner.headers)).status_code == 409
    swapped = {**form, "notes": [*form["notes"][1:], extra]}
    response = await client.put(url, json=swapped, headers=room.owner.headers)
    assert response.status_code == 200, response.text
    assert response.json()["notes"][-1]["title"] == "Extra"


async def test_the_relational_link_flag_is_saved(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    document_id = await _document(client, room)
    await _note(client, room, document_id, room.owner, title="A")
    form = _form(await _detail(client, room, document_id, room.owner))

    form["notes"][0]["relational_link"] = True
    response = await client.put(
        f"{room.url(document_id)}/full", json=form, headers=room.owner.headers
    )

    assert response.status_code == 200, response.text
    assert response.json()["notes"][0]["relational_link"] is True
