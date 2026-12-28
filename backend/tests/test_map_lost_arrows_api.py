"""Relations hidden from the member who deletes one of their ends come back
when that end does (ticket #508), and that member is told nothing."""

import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import relationship_maps_repo
from app.db.models import RelationshipMapLostArrowRow
from app.main import app

Headers = dict[str, str]


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


def _id() -> str:
    return str(uuid.uuid4())


def _text_card(text: str, **fields: Any) -> dict[str, Any]:
    return {"id": _id(), "text": text, "x": 10, "y": 20, **fields}


def _arrow(from_end: dict[str, str], to_end: dict[str, str], **fields: Any) -> dict[str, Any]:
    return {"id": _id(), "from_end": from_end, "to_end": to_end, **fields}


@dataclass
class _Table:
    """A Room with a map Players can edit."""

    client: AsyncClient
    room: str
    map_id: str
    master: Headers
    player: Headers

    async def new_map(self) -> str:
        """Another map of the Room that Players can edit."""
        maps = f"/rooms/{self.room}/maps"
        created = await self.client.post(maps, json={"name": "Court"}, headers=self.master)
        map_id = str(created.json()["id"])
        opened = await self.client.patch(
            f"{maps}/{map_id}", json={"players_can_edit": True}, headers=self.master
        )
        assert opened.status_code == 200, opened.text
        return map_id

    async def patch(
        self, editor: Headers, *deleted: str, map_id: str | None = None, **items: Any
    ) -> dict[str, Any]:
        """Saves these new items and deletions, as the page does."""
        response = await self.client.patch(
            f"/rooms/{self.room}/maps/{map_id or self.map_id}/board",
            json={
                **items,
                "created_ids": [item["id"] for kind in items.values() for item in kind],
                "deleted_ids": list(deleted),
            },
            headers=editor,
        )
        assert response.status_code == 200, response.text
        body: dict[str, Any] = response.json()
        return body

    async def arrows(self, viewer: Headers, map_id: str | None = None) -> dict[str, Any]:
        """The arrows `viewer` sees, by id."""
        response = await self.client.get(
            f"/rooms/{self.room}/maps/{map_id or self.map_id}", headers=viewer
        )
        return {arrow["id"]: arrow for arrow in response.json()["arrows"]}


async def _join(client: AsyncClient, room: str, master: Headers, player: Headers) -> None:
    invite = await client.post(
        f"/rooms/{room}/invitations", json={"role": "player"}, headers=master
    )
    await client.post(f"/invitations/{invite.json()['code']}/accept", headers=player)


async def _table(client: AsyncClient, make_token: Callable[..., str]) -> _Table:
    master = {"Authorization": f"Bearer {make_token(_id())}"}
    player = {"Authorization": f"Bearer {make_token(_id())}"}
    room = (await client.post("/rooms", json={"name": "Los Angeles"}, headers=master)).json()["id"]
    await _join(client, room, master, player)
    table = _Table(client, room, "", master, player)
    table.map_id = await table.new_map()
    return table


async def _kept(session: AsyncSession) -> int:
    return await session.scalar(select(func.count(RelationshipMapLostArrowRow.id))) or 0


async def test_undoing_a_deletion_brings_back_what_the_player_could_not_see(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    document = await client.post(
        f"/rooms/{table.room}/documents",
        json={"name": "Sire", "visibility": "master"},
        headers=table.master,
    )
    hidden: dict[str, Any] = {"id": _id(), "document_id": document.json()["id"], "x": 0, "y": 0}
    x, y = _text_card("X"), _text_card("Y")
    group: dict[str, Any] = {
        "id": _id(),
        "title": "Coterie",
        "x": 0,
        "y": 0,
        "width": 200,
        "height": 100,
    }
    x_end, y_end = {"card_id": x["id"]}, {"card_id": y["id"]}
    group_end, hidden_end = {"group_id": group["id"]}, {"card_id": hidden["id"]}
    shown = _arrow(x_end, y_end, label="ally of")
    secret = _arrow(
        x_end,
        y_end,
        master_only=True,
        direction="both",
        label="sire of",
        reverse_label="childe of",
        label_position=1,
        label_offset=12,
        label_past=150,
        reverse_label_position=0.75,
        reverse_label_offset=-8,
        bend=-60,
        line_style="dashed",
        head="dot",
        reverse_head="open",
        from_side="top",
        to_side="left",
        label_orientation="along",
        color="red",
    )
    to_hidden = _arrow(hidden_end, x_end, label="watches")
    of_group = _arrow(group_end, hidden_end)
    await table.patch(
        table.master,
        groups=[group],
        cards=[hidden, x, y],
        arrows=[shown, secret, to_hidden, of_group],
    )
    before = await table.arrows(table.master)
    assert set(before) == {shown["id"], secret["id"], to_hidden["id"], of_group["id"]}
    assert set(await table.arrows(table.player)) == {shown["id"]}

    # Undo, redo, undo again.
    for _ in range(2):
        deleted = await table.patch(table.player, x["id"], group["id"], shown["id"])
        assert deleted["arrows"] == []
        assert await table.arrows(table.master) == {}
        assert await _kept(db_session) == 3

        undone = await table.patch(table.player, groups=[group], cards=[x], arrows=[shown])
        assert [arrow["id"] for arrow in undone["arrows"]] == [shown["id"]]
        assert not {secret["id"], to_hidden["id"], of_group["id"]} & set(str(undone).split("'"))
        assert set(await table.arrows(table.player)) == {shown["id"]}
        assert await table.arrows(table.master) == before
        assert await _kept(db_session) == 0


async def test_the_player_gets_the_same_answers_with_and_without_a_hidden_relation(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    x, y = _text_card("X"), _text_card("Y")
    answers = []
    for secrets in (0, 1):
        # The same ids on both rounds, so the answers can be compared whole.
        await table.patch(
            table.master,
            cards=[x, y],
            arrows=[
                _arrow({"card_id": x["id"]}, {"card_id": y["id"]}, master_only=True)
                for _ in range(secrets)
            ],
        )
        for body in (
            await table.patch(table.player, x["id"]),
            await table.patch(table.player, cards=[x]),
        ):
            answers.append({k: v for k, v in body.items() if k not in ("updated_at", "revision")})
        assert len(await table.arrows(table.master)) == secrets
        await table.patch(table.master, x["id"], y["id"])

    assert answers[:2] == answers[2:]


async def test_a_kept_relation_can_be_read_by_the_backend_of_before_and_of_after(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    # Ticket #519: a code rollback leaves what the later backend kept.
    table = await _table(client, make_token)
    x, y = _text_card("X"), _text_card("Y")
    ends = {"card_id": x["id"]}, {"card_id": y["id"]}
    plain = _arrow(*ends, master_only=True, label="a", label_position=1)
    past = _arrow(*ends, master_only=True, label="b", label_position=1, label_past=150)
    await table.patch(table.master, cards=[x, y], arrows=[plain, past])
    before = await table.arrows(table.master)
    await table.patch(table.player, x["id"])

    rows = (await db_session.scalars(select(RelationshipMapLostArrowRow))).all()
    kept = {str(row.id): row.content for row in rows}
    # No key the backend of before doesn't know, but for a label past an end.
    assert not {"label_past", "reverse_label_past"} & kept[plain["id"]].keys()
    assert kept[past["id"]]["label_past"] == 150
    assert "reverse_label_past" not in kept[past["id"]]

    # A key of a later backend is no reason to fail.
    for row in rows:
        row.content = {**row.content, "column_of_a_later_ticket": 1}
    await db_session.flush()
    await table.patch(table.player, cards=[x])
    assert await table.arrows(table.master) == before


async def test_a_relation_stays_lost_without_its_other_end_or_after_a_day(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    x, y = _text_card("X"), _text_card("Y")
    secret = _arrow({"card_id": x["id"]}, {"card_id": y["id"]}, master_only=True)
    await table.patch(table.master, cards=[x, y], arrows=[secret])

    await table.patch(table.player, x["id"])
    await table.patch(table.master, y["id"])
    await table.patch(table.player, cards=[x])
    assert await table.arrows(table.master) == {}
    await table.patch(table.master, cards=[y])
    assert set(await table.arrows(table.master)) == {secret["id"]}

    await table.patch(table.player, x["id"])
    now = datetime.now(UTC)
    await relationship_maps_repo.remove_old_lost_arrows(db_session, now)
    assert await _kept(db_session) == 1
    await db_session.execute(
        update(RelationshipMapLostArrowRow).values(lost_at=now - timedelta(days=1, minutes=1))
    )
    await table.patch(table.player, cards=[x])
    assert await table.arrows(table.master) == {}
    await relationship_maps_repo.remove_old_lost_arrows(db_session, now)
    assert await _kept(db_session) == 0


async def test_a_card_id_of_another_map_brings_nothing_back(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    x, y = _text_card("X"), _text_card("Y")
    secret = _arrow({"card_id": x["id"]}, {"card_id": y["id"]}, master_only=True)
    await table.patch(table.master, cards=[x, y], arrows=[secret])
    await table.patch(table.player, x["id"], y["id"])

    other = await table.new_map()
    await table.patch(table.player, map_id=other, cards=[x, y])

    assert await table.arrows(table.master, other) == {}
    assert await table.arrows(table.master) == {}
    assert await _kept(db_session) == 1


async def test_a_relation_the_player_never_saw_does_not_show_when_its_end_is_revealed(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    m, y = _text_card("M", master_only=True), _text_card("Y")
    relation = _arrow({"card_id": m["id"]}, {"card_id": y["id"]}, label="SECRET")
    await table.patch(table.master, cards=[m, y], arrows=[relation])
    await table.patch(table.player, y["id"])
    await table.patch(table.master, m["id"])
    await table.patch(table.master, cards=[{**m, "master_only": False}])

    undone = await table.patch(table.player, cards=[y])

    assert len(undone["cards"]) == 2
    assert undone["arrows"] == []
    assert "SECRET" not in str(undone)
    assert await table.arrows(table.master) == {}


async def test_a_relation_left_out_does_not_come_back_through_the_master(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    documents = f"/rooms/{table.room}/documents"
    document = (
        await client.post(
            documents, json={"name": "Sire", "visibility": "master"}, headers=table.master
        )
    ).json()["id"]
    hidden: dict[str, Any] = {"id": _id(), "document_id": document, "x": 0, "y": 0}
    y = _text_card("Y")
    relation = _arrow({"card_id": hidden["id"]}, {"card_id": y["id"]}, label="SECRET")
    await table.patch(table.master, cards=[hidden, y], arrows=[relation])
    await table.patch(table.player, y["id"])
    shown = await client.patch(
        f"{documents}/{document}", json={"visibility": "room"}, headers=table.master
    )
    assert shown.status_code == 200, shown.text
    assert (await table.patch(table.player, cards=[y]))["arrows"] == []

    await table.patch(table.master, y["id"])
    await table.patch(table.master, cards=[y])

    assert await table.arrows(table.player) == {}
    assert await _kept(db_session) == 0


async def test_the_same_relation_id_lost_on_another_map_leaves_the_first_alone(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    other = await table.new_map()
    x, y, z = _text_card("X"), _text_card("Y"), _text_card("Z")
    secret = _arrow({"card_id": x["id"]}, {"card_id": y["id"]}, master_only=True, label="first")
    await table.patch(table.master, cards=[x, y], arrows=[secret])
    await table.patch(table.player, x["id"])

    w = _text_card("W")
    copy = {**secret, "from_end": {"card_id": z["id"]}, "to_end": {"card_id": w["id"]}}
    await table.patch(table.master, map_id=other, cards=[z, w], arrows=[copy])
    await table.patch(table.player, z["id"], map_id=other)
    assert await _kept(db_session) == 2

    await table.patch(table.player, cards=[x])
    assert (await table.arrows(table.master))[secret["id"]]["label"] == "first"


async def test_kept_relations_are_capped_and_go_with_their_document(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(relationship_maps_repo, "MAX_ARROWS_PER_MAP", 2)
    table = await _table(client, make_token)
    documents = f"/rooms/{table.room}/documents"
    document = (
        await client.post(
            documents, json={"name": "Sire", "visibility": "master"}, headers=table.master
        )
    ).json()["id"]
    hidden: dict[str, Any] = {"id": _id(), "document_id": document, "x": 0, "y": 0}
    cards = [_text_card(name) for name in "ABC"]
    arrows = [_arrow({"card_id": hidden["id"]}, {"card_id": card["id"]}) for card in cards]
    await table.patch(table.master, cards=[hidden, *cards], arrows=arrows)
    for card in cards:
        await table.patch(table.player, card["id"])

    kept = await db_session.scalars(select(RelationshipMapLostArrowRow.id))
    assert {str(arrow_id) for arrow_id in kept} == {arrow["id"] for arrow in arrows[1:]}

    deleted = await client.delete(f"{documents}/{document}", headers=table.master)
    assert deleted.status_code in (200, 204), deleted.text
    assert await _kept(db_session) == 0


def _group() -> dict[str, Any]:
    """A group without a title: hidden from who sees none of its cards."""
    return {"id": _id(), "x": 0, "y": 0, "width": 200, "height": 100}


async def _hidden_group(table: _Table) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """A group hidden from the Players, with a relation to a card they see:
    the group, its card and the visible card."""
    group = _group()
    held = _text_card("held", master_only=True, group_id=group["id"])
    y = _text_card("Y")
    relation = _arrow({"group_id": group["id"]}, {"card_id": y["id"]}, label="SECRET")
    await table.patch(table.master, groups=[group], cards=[held, y], arrows=[relation])
    assert await table.arrows(table.player) == {}
    return group, held, y


async def test_two_players_cannot_show_a_relation_by_reusing_a_group_id(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    other = {"Authorization": f"Bearer {make_token(_id())}"}
    await _join(client, table.room, table.master, other)
    group, _, y = await _hidden_group(table)
    created = await client.post(
        f"/rooms/{table.room}/documents",
        json={"name": "Mine", "visibility": "private"},
        headers=other,
    )
    own = {"id": _id(), "document_id": created.json()["id"], "x": 0, "y": 0}

    await table.patch(table.player, y["id"])
    await table.patch(table.master, group["id"])
    reused = await table.patch(other, groups=[group], cards=[{**own, "group_id": group["id"]}])
    undone = await table.patch(table.player, cards=[y])

    assert "SECRET" not in f"{reused}{undone}"
    for viewer in (table.player, other, table.master):
        assert await table.arrows(viewer) == {}


async def test_one_player_cannot_show_it_either_in_one_save_or_two(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    for at_once in (True, False):
        group, _, y = await _hidden_group(table)
        await table.patch(table.player, y["id"])
        await table.patch(table.master, group["id"])
        if at_once:
            answers = [await table.patch(table.player, groups=[group], cards=[y])]
        else:
            answers = [
                await table.patch(table.player, groups=[group]),
                await table.patch(table.player, cards=[y]),
            ]
        assert "SECRET" not in str(answers)
        # Nor later, through the Master.
        await table.patch(table.master, y["id"])
        await table.patch(table.master, cards=[y])
        assert await table.arrows(table.player) == {}


async def test_a_group_deleted_by_one_player_and_sent_by_another_brings_nothing_back(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    other = {"Authorization": f"Bearer {make_token(_id())}"}
    await _join(client, table.room, table.master, other)
    group, y = _group(), _text_card("Y", master_only=True)
    relation = _arrow({"group_id": group["id"]}, {"card_id": y["id"]})
    await table.patch(table.master, groups=[group], cards=[y], arrows=[relation])

    await table.patch(table.player, group["id"])
    await table.patch(table.player, groups=[group])
    assert set(await table.arrows(table.master)) == {relation["id"]}

    await table.patch(table.player, group["id"])
    await table.patch(other, groups=[group])
    assert await table.arrows(table.master) == {}
    assert await _kept(db_session) == 0


async def test_undoing_still_works_beside_a_hidden_group(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    table = await _table(client, make_token)
    _, _, y = await _hidden_group(table)
    before = await table.arrows(table.master)

    await table.patch(table.player, y["id"])
    undone = await table.patch(table.player, cards=[y])

    assert undone["arrows"] == []
    assert await table.arrows(table.master) == before
