"""SQLAlchemy table definitions. Alembic migrations (backend/migrations) are
generated from these; the repositories map rows to the domain dataclasses in
app/domain/models.py."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    """Declarative base of every table, and the metadata Alembic compares
    against."""


# Full-text search (spec 21, migration c4e9a7f1d3b2). One text search
# configuration for every language: `simple` (lower case, no stemming, no stop
# words) behind `unaccent`, since a Room mixes Italian and English. Each
# searchable table carries a generated `search_vector` with a GIN index; the
# column is deferred so ordinary reads never load it.
SEARCH_CONFIG = "public.search_simple_unaccent"


def _search_text(column: str) -> str:
    """SQL for `column` as a reader sees it: every mention token (spec 19c,
    20) replaced by its name, so `#[Drago](doc:<uuid>)` is indexed as
    "Drago" and never by its kind or id."""
    return (
        f"regexp_replace({column}, "
        r"'[@#]\[((?:[^]\\]|\\.)*)\]\((user|doc|tag):[0-9a-fA-F-]{36}\)', "
        r"'\1', 'g')"
    )


def _search_vector(column: str, weight: str | None = None) -> str:
    """SQL for the `tsvector` of `column` under `SEARCH_CONFIG`, weighted."""
    vector = f"to_tsvector('{SEARCH_CONFIG}'::regconfig, {_search_text(column)})"
    return vector if weight is None else f"setweight({vector}, '{weight}')"


def _search_index(table: str) -> Index:
    """The GIN index on a table's `search_vector`."""
    return Index(f"ix_{table}_search_vector", "search_vector", postgresql_using="gin")


# User ids (created_by / user_id below) intentionally have no DB-level FK to
# Supabase Auth's `auth.users` - see architecture.md's Backend Data Access
# note. The id always comes from a server-verified JWT `sub` claim
# (app/auth/), never from unchecked input, so the FK would only guard
# against a bug this app cannot have; it also couples our migrations to a
# schema we don't own and blocks integration tests from using synthetic
# user ids.


class RoomRow(Base):
    """A Room. Deleting it cascades to everything in it."""

    __tablename__ = "rooms"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    game_system: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default="active")
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    players_can_create_documents: Mapped[bool] = mapped_column(Boolean, default=True)
    # The level new content starts at when a request names none (VR-05,
    # spec 22): room, master or private, never selective.
    default_visibility: Mapped[str] = mapped_column(
        String(20), server_default=text("'room'"), default="room"
    )
    # The Room's image (spec 26), a Storage path like `users.avatar_path`.
    image_path: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MembershipRow(Base):
    """A user's role in a Room; unique per (room, user)."""

    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("room_id", "user_id", name="uq_membership_room_user"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    role: Mapped[str] = mapped_column(String(20))
    is_admin: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TagRow(Base):
    """A Room's Tag; names are unique within a Room."""

    __tablename__ = "tags"
    __table_args__ = (
        UniqueConstraint("room_id", "name", name="uq_tag_room_name"),
        _search_index("tags"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(100))
    category: Mapped[str | None] = mapped_column(String(100))
    # Non-NULL = a Main Tag (spec 11); Documents group by these in ascending
    # order. A label like `category`, never a constraint: positions are
    # rewritten together, so gaps and ties are harmless.
    main_position: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR, Computed(_search_vector("name"), persisted=True), deferred=True
    )


class TagCombinationRow(Base):
    """A combination of Tags the Room groups Documents by (spec 11_2); its
    Tags are in `tag_combination_tags`."""

    __tablename__ = "tag_combinations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    # Same numbering as `TagRow.main_position`: singles and combinations
    # interleave in one order.
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TagCombinationTagRow(Base):
    """Links a combination to one of its Tags."""

    __tablename__ = "tag_combination_tags"

    combination_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tag_combinations.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class InvitationRow(Base):
    """A Room invitation, looked up by its unique `code`: a shareable link, or
    a direct invitation addressed to one user (`invitee_user_id`)."""

    __tablename__ = "invitations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    code: Mapped[str] = mapped_column(String(64), unique=True)
    role: Mapped[str] = mapped_column(String(20))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Set for a direct invitation to a Friend (FR-F5, spec 18_1b): only this
    # user may accept it. NULL for a shareable link.
    invitee_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)


class UserRow(Base):
    """A mirror of Supabase Auth's `auth.users` (id + email) plus the
    profile the user edits on the Account page, per architecture.md's
    Storage Model. Upserted opportunistically whenever a user creates a
    Room, accepts an invitation or edits their profile; see
    app/db/users_repo.py."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    email: Mapped[str | None] = mapped_column(String(320))
    display_name: Mapped[str | None] = mapped_column(String(60))
    pronouns: Mapped[str | None] = mapped_column(String(40))
    bio: Mapped[str | None] = mapped_column(Text)
    # Storage path in the images bucket, like document_images.storage_path.
    avatar_path: Mapped[str | None] = mapped_column(String(500))
    # Set once the Google name/picture have been copied in as defaults.
    profile_prefilled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # The map palette this user sees (spec 78): 'protan', 'deutan', 'tritan';
    # null is the standard palette. Only the drawing changes, never stored colors.
    color_palette: Mapped[str | None] = mapped_column(String(10))
    # How Document pages are laid out (ticket 86): 'single' for one column;
    # null is the default, two balanced columns on wide screens.
    document_layout: Mapped[str | None] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuthIdentityRow(Base):
    """A provider account (Google, Discord or GitHub) a user signs in with
    (ticket 73 step 3), with what the provider last said about it."""

    __tablename__ = "auth_identities"
    __table_args__ = (
        UniqueConstraint("provider", "provider_user_id", name="uq_auth_identities_provider_user"),
        Index("ix_auth_identities_email_lower", text("lower(email)")),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    provider: Mapped[str] = mapped_column(String(20))
    provider_user_id: Mapped[str] = mapped_column(String(255))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    email: Mapped[str | None] = mapped_column(String(320))
    email_verified: Mapped[bool] = mapped_column(Boolean, server_default=false())
    name: Mapped[str | None] = mapped_column(String(200))
    avatar_url: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_sign_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSessionRow(Base):
    """One signed-in browser (ticket 73 step 3): the hash of its current
    refresh token and of the one before it, kept for a short grace after a
    rotation (app/db/auth_repo.py)."""

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    identity_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("auth_identities.id", ondelete="CASCADE")
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    previous_token_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(300))


class ApiKeyRow(Base):
    """A personal read-only key for apps and bots (ticket 89): its sha256,
    never the key, and what the Account page lists. A revoked key stays,
    with `revoked_at`, until the account goes."""

    __tablename__ = "api_keys"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    name: Mapped[str] = mapped_column(String(60))
    prefix: Mapped[str] = mapped_column(String(16))
    key_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLogRow(Base):
    """An audited change (Invariant 7), with its before/after values in
    `details`. Indexed by Room and time for the visibility history (spec
    22)."""

    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_room_id_created_at", "room_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    actor_user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    target_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    action: Mapped[str] = mapped_column(String(50))
    details: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# A Document's subtitle (spec 28_0) is NULL when unset, and a NULL would make
# the whole `||` of its search vector NULL.
_SUBTITLE_TEXT = "coalesce(subtitle, '')"


class DocumentRow(Base):
    """A Document. Its Owners, Tags, grants, images and Posts live in their own
    tables and cascade with it."""

    __tablename__ = "documents"
    __table_args__ = (_search_index("documents"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(200))
    # One line under the name (spec 28_0), None when unset.
    subtitle: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    visibility: Mapped[str] = mapped_column(String(20), default="room")
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    # The member who plays this Document as a Character (D-23, spec 17), or
    # None. Cleared when they leave the Room (D-15); no FK, like every user id.
    played_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # Spec 21: the name weighs more than the description; spec 28_0: the
    # subtitle weighs like the name.
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            f"{_search_vector('name', 'A')} || "
            f"{_search_vector(_SUBTITLE_TEXT, 'A')} || "
            f"{_search_vector('description', 'B')}",
            persisted=True,
        ),
        deferred=True,
    )


class DocumentTagRow(Base):
    """Links a Document to one of its Tags."""

    __tablename__ = "document_tags"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class DocumentOwnerRow(Base):
    """An explicit Owner of a Document (D-12). The Master's implicit Ownership
    has no row."""

    __tablename__ = "document_owners"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class DocumentVisibilityGrantRow(Base):
    """A user who may see a Selective Document besides its Owners and the
    Master."""

    __tablename__ = "document_visibility_grants"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class NoteRow(Base):
    """A Note on a Document (spec 12): its own title, description and
    visibility. Not a Post - Notes belong to the Document, not its Thread."""

    __tablename__ = "document_notes"
    __table_args__ = (_search_index("document_notes"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    visibility: Mapped[str] = mapped_column(String(20), default="room")
    position: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Spec 41: only a flagged Note's mentions feed the mention map.
    relational_link: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false"), default=False
    )
    # Spec 21: the title weighs more than the text.
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            f"{_search_vector('title', 'A')} || {_search_vector('description', 'B')}",
            persisted=True,
        ),
        deferred=True,
    )


class NoteVisibilityGrantRow(Base):
    """A user who may see a Selective Note besides the Document's Owners and
    the Master."""

    __tablename__ = "document_note_visibility_grants"

    note_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("document_notes.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class GlossaryEntryRow(Base):
    """A Room's Glossary entry (spec 79): a term with aliases, a definition,
    its own visibility and Tags. `aliases` is the list as typed; the
    normalized term and aliases live in `glossary_entry_keys`, where a unique
    key keeps a Room from defining a word twice."""

    __tablename__ = "glossary_entries"
    __table_args__ = (_search_index("glossary_entries"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    term: Mapped[str] = mapped_column(String(120))
    aliases: Mapped[list[str]] = mapped_column(
        ARRAY(String(120)), server_default=text("'{}'::varchar[]"), default=list
    )
    # The aliases joined by spaces, for the search vector (`array_to_string`
    # isn't immutable, so it can't feed a generated column).
    alias_text: Mapped[str] = mapped_column(Text, server_default="", default="")
    definition: Mapped[str] = mapped_column(Text, default="")
    visibility: Mapped[str] = mapped_column(String(20), default="room")
    # Whether the term is highlighted in texts (spec 79 Decision 12).
    highlight: Mapped[bool] = mapped_column(Boolean, server_default=text("true"), default=True)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Spec 21: the term and its aliases weigh more than the definition.
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(
            f"{_search_vector('term', 'A')} || "
            f"{_search_vector('alias_text', 'A')} || "
            f"{_search_vector('definition', 'B')}",
            persisted=True,
        ),
        deferred=True,
    )


class GlossaryEntryKeyRow(Base):
    """A normalized term or alias of an entry (lower case, no accents): unique
    in a Room, so a word has one definition."""

    __tablename__ = "glossary_entry_keys"
    __table_args__ = (UniqueConstraint("room_id", "key", name="uq_glossary_entry_keys_room_key"),)

    entry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("glossary_entries.id", ondelete="CASCADE"), primary_key=True
    )
    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )


class GlossaryEntryTagRow(Base):
    """A Tag on a Glossary entry."""

    __tablename__ = "glossary_entry_tags"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("glossary_entries.id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True
    )


class GlossaryEntryDocumentRow(Base):
    """A Document an entry links to (spec 79 Decision 1), in display order."""

    __tablename__ = "glossary_entry_documents"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("glossary_entries.id", ondelete="CASCADE"), primary_key=True
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    position: Mapped[int] = mapped_column(Integer)


class GlossaryEntryGrantRow(Base):
    """A user who may see a Selective entry besides its author and the
    Master."""

    __tablename__ = "glossary_entry_visibility_grants"

    entry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("glossary_entries.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class PostRow(Base):
    """A Post in a Document's main Thread (requirements.md's data model).
    There is no separate `threads` table: a Document has exactly one Thread
    (D-20/I-11), so a Post points straight at its Document. `kind` is only
    ever "comment": Details (D-18) are the Notes of `document_notes`."""

    __tablename__ = "posts"
    __table_args__ = (_search_index("posts"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[str] = mapped_column(String(20), default="comment")
    body: Mapped[str] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(String(20), default="room")
    # The Character this Post is written as (D-24, spec 17), or None. SET
    # NULL, not CASCADE: deleting the Character turns its Posts back into
    # plain ones, which shows the real author and so widens nothing.
    as_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL"), index=True
    )
    # The Post this one answers (spec 19, FR-T1), always of the same Document;
    # None for a top-level Comment.
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Pin and resolution of a top-level Comment (spec 19c Decisions 3-4).
    # `resolved_by` names a user, so like `author_id` it has no foreign key
    # (no FK to `auth.users`, architecture.md -> Backend Data Access).
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    # The latest promotion of the Comment's text (spec 19c Decision 5):
    # when, by whom, into what (`description` or `document`) and, for a new
    # Document, which one. SET NULL: deleting that Document keeps the mark.
    promoted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    promoted_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    promoted_to: Mapped[str | None] = mapped_column(String(20))
    promoted_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL"), index=True
    )
    # Spec 21: NULL once deleted, so a placeholder is never found.
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed(f"CASE WHEN deleted_at IS NULL THEN {_search_vector('body')} END", persisted=True),
        deferred=True,
    )


class PostVisibilityGrantRow(Base):
    """A user who may see a Selective Post besides its author and the
    Master."""

    __tablename__ = "post_visibility_grants"

    post_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class CommentReactionRow(Base):
    """One member's emoji on a Comment (spec 19c, FR-T6). The primary key
    lets a member use each emoji once per Comment; the emoji itself is
    checked by `app/domain/reactions.py::parse_emoji`. Goes with its Comment
    (CASCADE); deleting a Comment, which keeps its row, clears its reactions
    in the API."""

    __tablename__ = "comment_reactions"

    comment_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    emoji: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DocumentMentionRow(Base):
    """A backlink (spec 20, FR-D4): a source (a Document's description, one of
    its Notes or one of its Comments) mentions a Document or a Tag of the
    same Room, with an excerpt around the mention. Rewritten whenever its
    source is saved; goes with the source Document, the Note, the Comment and
    the target (CASCADE). Exactly one target, and the source columns match
    `source_kind` (CHECKs)."""

    __tablename__ = "document_mentions"
    __table_args__ = (
        CheckConstraint(
            "(target_document_id IS NULL) <> (target_tag_id IS NULL)",
            name="ck_document_mentions_one_target",
        ),
        CheckConstraint(
            "(source_kind = 'description' AND note_id IS NULL AND comment_id IS NULL)"
            " OR (source_kind = 'note' AND note_id IS NOT NULL AND comment_id IS NULL)"
            " OR (source_kind = 'comment' AND comment_id IS NOT NULL AND note_id IS NULL)",
            name="ck_document_mentions_source",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    source_document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    source_kind: Mapped[str] = mapped_column(String(20))
    note_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("document_notes.id", ondelete="CASCADE"), index=True
    )
    comment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), index=True
    )
    target_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    target_tag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), index=True
    )
    excerpt: Mapped[str] = mapped_column(Text)


class DocumentReadRow(Base):
    """When a member last opened a Document's detail page (spec 19b): the
    Comments created after it, by someone else, are new to them. Deleted with
    the Document, and by the API when the member leaves the Room."""

    __tablename__ = "document_reads"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    last_read_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class BookmarkGroupRow(Base):
    """A member's own group of bookmarks in one Room (ticket #450, D-54): one
    level, a name and a position. `user_id` has no foreign key, like every
    user reference; the rows go with the Room, with the member when they
    leave (the API), and with the account (`erase_personal_rows`)."""

    __tablename__ = "bookmark_groups"
    __table_args__ = (
        Index("ix_bookmark_groups_room_id_user_id", "room_id", "user_id"),
        # The target of `bookmarks`' composite foreign key: a bookmark can
        # only sit in a group of the same member and Room.
        UniqueConstraint("id", "user_id", "room_id", name="uq_bookmark_groups_id_user_room"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    name: Mapped[str] = mapped_column(String(60))
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class BookmarkRow(Base):
    """A member's bookmark of a Document (ticket #450, D-54) or of a free or
    geographic map (ticket #467), never both, one per member and Document or
    map. It sits in the fixed spotlight group (`spotlight`), in one
    of the member's groups (`group_id`) or in none, ordered by `position`
    there. `spotlighted_at` is when a Master's spotlight added it. Kept
    while the member can't see the Document or map (hidden on every read);
    deleted with it, the group's deletion only ungroups it."""

    __tablename__ = "bookmarks"
    __table_args__ = (
        UniqueConstraint("user_id", "document_id", name="uq_bookmarks_user_document"),
        UniqueConstraint("user_id", "map_id", name="uq_bookmarks_user_map"),
        CheckConstraint("NOT (spotlight AND group_id IS NOT NULL)", name="ck_bookmarks_one_place"),
        CheckConstraint(
            "(document_id IS NULL) <> (map_id IS NULL)", name="ck_bookmarks_one_target"
        ),
        Index("ix_bookmarks_room_id_user_id", "room_id", "user_id"),
        # The group must be the same member's, in the same Room. Deleting it
        # clears `group_id` only (the column list needs Postgres 15+); a
        # NULL `group_id` skips the check (MATCH SIMPLE).
        ForeignKeyConstraint(
            ["group_id", "user_id", "room_id"],
            ["bookmark_groups.id", "bookmark_groups.user_id", "bookmark_groups.room_id"],
            name="fk_bookmarks_group_same_member",
            ondelete="SET NULL (group_id)",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    map_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("relationship_maps.id", ondelete="CASCADE", name="fk_bookmarks_map_id"),
        index=True,
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    spotlight: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    position: Mapped[int] = mapped_column(Integer)
    spotlighted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DocumentVersionRow(Base):
    """A revision of a Document: its name, subtitle (spec 28_0), description
    and Notes (spec 24b). `notes` is a list of `{id, title, description, visibility,
    selective_user_ids}` in display order. Deleted with the Document."""

    __tablename__ = "document_versions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    subtitle: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    edited_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DocumentImageRow(Base):
    """An image in a Document's gallery. Only the Storage path is kept here,
    never the bytes."""

    __tablename__ = "document_images"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    # The Comment this image was attached to, if any. CASCADE, not SET NULL:
    # un-linking would silently widen a Private Comment's image to everyone
    # who sees the Document.
    post_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), index=True
    )
    storage_path: Mapped[str] = mapped_column(String(500))
    # The small copy that lists show (ticket #534), equal to `storage_path` for an
    # image already that small. Null until app/db/small_images.py makes it.
    small_path: Mapped[str | None] = mapped_column(String(500))
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # The image that leads the Document (spec 07). At most one per Document:
    # the partial unique index below is what actually enforces it, so two
    # concurrent "set favorite" requests can't both win.
    is_favorite: Mapped[bool] = mapped_column(Boolean, server_default=text("false"), default=False)

    __table_args__ = (
        Index(
            "uq_document_images_one_favorite",
            "document_id",
            unique=True,
            postgresql_where=text("is_favorite"),
        ),
    )


class DocumentFileRow(Base):
    """A PDF Attachment on a Document (D-21, spec 16). Only the Storage path is
    kept here, never the bytes. Cascades with the Document, but its Storage
    object doesn't: deleting a Document or a Room queues every file for
    removal first (`app/api/document_files.py::remove_files`)."""

    __tablename__ = "document_files"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    storage_path: Mapped[str] = mapped_column(String(500))
    display_name: Mapped[str] = mapped_column(String(200))
    size_bytes: Mapped[int] = mapped_column(Integer)
    content_type: Mapped[str] = mapped_column(String(100))
    uploaded_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FriendshipRow(Base):
    """A Friendship or a request for one (D-26, spec 18), not tied to any
    Room. One row per pair: the two ids are stored ordered and unique
    together. A declined row is kept for the 30-day cooldown (D-27)."""

    __tablename__ = "friendships"
    __table_args__ = (
        UniqueConstraint("user_low", "user_high", name="uq_friendships_pair"),
        CheckConstraint("user_low < user_high", name="ck_friendships_ordered_pair"),
        CheckConstraint(
            "requested_by IN (user_low, user_high)", name="ck_friendships_requested_by_in_pair"
        ),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined')", name="ck_friendships_status"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    user_low: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_high: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    requested_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    status: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    hidden_from_sender: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false"), default=False
    )


class FriendCodeRow(Base):
    """A user's Friend code (D-27, FR-F4): one per user, unique across
    users. Regenerating overwrites it, so the old code stops working."""

    __tablename__ = "friend_codes"

    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    code: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RevealRow(Base):
    """A Reveal (FR-V2, VR-06, spec 22): the Master widened who sees a
    Document, a Note or a Comment in one step. `document_id` is the Document
    the content is or belongs to; `note_id`/`comment_id` say which Note or
    Comment, as `content_kind` says (CHECK). Separate FK columns rather than
    one `content_id`, so the row goes with whatever it revealed (CASCADE),
    like `document_mentions`. Its recipients are in `reveal_recipients`."""

    __tablename__ = "reveals"
    __table_args__ = (
        CheckConstraint(
            "(content_kind = 'document' AND note_id IS NULL AND comment_id IS NULL)"
            " OR (content_kind = 'note' AND note_id IS NOT NULL AND comment_id IS NULL)"
            " OR (content_kind = 'comment' AND comment_id IS NOT NULL AND note_id IS NULL)",
            name="ck_reveals_content",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    content_kind: Mapped[str] = mapped_column(String(20))
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    note_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("document_notes.id", ondelete="CASCADE"), index=True
    )
    comment_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("posts.id", ondelete="CASCADE"), index=True
    )
    revealed_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    revealed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RevealRecipientRow(Base):
    """A member who gained access through a Reveal (spec 22 Decision 3), and
    when they first opened it (`seen_at`, NULL until then). Goes with its
    Reveal; deleted by the API when the member leaves the Room."""

    __tablename__ = "reveal_recipients"

    reveal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("reveals.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, index=True)
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class StorageCleanupRow(Base):
    """A Storage object that may no longer be referenced by any
    `document_images`, `document_files` or `users.avatar_path` row and must
    be removed once that's certain - see app/db/storage_cleanup.py. Storage
    isn't part of the Postgres transaction, so this is how a rolled-back or
    half-finished image or file change is reconciled instead of leaving an
    orphan or a broken link."""

    __tablename__ = "storage_cleanup"

    storage_path: Mapped[str] = mapped_column(String(500), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )


class RequestStatsHourlyRow(Base):
    """One hour of one route group's requests (ticket 75 Decision 7): how
    many, how many answered 4xx and 5xx, and the latency histogram whose
    bucket bounds are `app/domain/request_stats.py::LATENCY_BOUNDS_MS`.
    Written by the minute flush (app/db/monitoring_repo.py), which adds to
    the hour's row; kept 90 days. No user, path or IP."""

    __tablename__ = "request_stats_hourly"

    hour: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    route_group: Mapped[str] = mapped_column(String(30), primary_key=True)
    requests: Mapped[int] = mapped_column(Integer)
    client_errors: Mapped[int] = mapped_column(Integer)
    server_errors: Mapped[int] = mapped_column(Integer)
    latency: Mapped[list[int]] = mapped_column(ARRAY(Integer))


class ErrorEventRow(Base):
    """A server error for the Admin page (ticket 75 Decision 7): when, which
    route template and method, the status, the exception's class and the
    request id to find its full log. Never the exception message (it can hold
    personal data) or the user; kept 30 days."""

    __tablename__ = "error_events"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    route: Mapped[str] = mapped_column(String(300))
    method: Mapped[str] = mapped_column(String(10))
    status: Mapped[int] = mapped_column(Integer)
    exc_type: Mapped[str | None] = mapped_column(String(100))
    request_id: Mapped[str] = mapped_column(String(32))


class ExportJobRow(Base):
    """A Room PDF being generated or ready to download (spec 23b, 23b_1c).
    `options` is the request (`app/domain/export_jobs.py::PdfOptions`), `status`
    follows `ExportStatus`. `storage_path` is the finished file in the private
    `exports/` prefix, kept for 24 hours (removed through `storage_cleanup`,
    after which the row is `expired` and the path null). At most one queued or
    running job per user and Room (a partial unique index)."""

    __tablename__ = "export_jobs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'done', 'failed', 'expired')",
            name="ck_export_jobs_status",
        ),
        Index(
            "uq_export_jobs_one_active",
            "room_id",
            "requested_by",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    options: Mapped[dict[str, Any]] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(20))
    storage_path: Mapped[str | None] = mapped_column(String(500))
    error: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ImportJobRow(Base):
    """A Document import being run or finished (spec 27). `payload` is the
    parsed files and the importer's choices while the job is active
    (`app/domain/import_files.py`), cleared when it ends so no content is kept
    (Decision 17); `result` is what it created, replaced and skipped, and
    `status` follows `ImportStatus`. At most one queued or running job per
    user and Room (a partial unique index)."""

    __tablename__ = "import_jobs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'running', 'done', 'failed')", name="ck_import_jobs_status"
        ),
        Index(
            "uq_import_jobs_one_active",
            "room_id",
            "requested_by",
            unique=True,
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    requested_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    status: Mapped[str] = mapped_column(String(20))
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    error: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Spec 59: the image phase's work list and how far it got, and when the
    # job last saved (a job is taken as lost when it stops progressing).
    progress: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    image_work: Mapped[list[Any] | None] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RelationshipMapRow(Base):
    """A relationship map of a Room (spec 28_1): a free board of Documents,
    text cards, groups and arrows that belong to it only. Its visibility uses
    the Comment levels with `created_by` as the "Owner" (Decision 3).
    Deleted with the Room; its groups, cards and arrows go with it. A row
    with `source_document_id` is a Document's mention map (spec 36)."""

    __tablename__ = "relationship_maps"
    __table_args__ = (
        UniqueConstraint("source_document_id", name="uq_relationship_maps_source_document"),
        CheckConstraint(
            "(source_document_id IS NULL AND mention_depth IS NULL)"
            " OR (source_document_id IS NOT NULL AND mention_depth >= 0 AND mention_depth <= 3)",
            name="ck_relationship_maps_mention_depth",
        ),
        CheckConstraint(
            "(kind = 'free' AND plane_width IS NULL AND plane_height IS NULL"
            " AND background_path IS NULL)"
            " OR (kind = 'geographic' AND plane_width >= 100 AND plane_width <= 20000"
            " AND plane_height >= 100 AND plane_height <= 20000"
            " AND source_document_id IS NULL)",
            name="ck_relationship_maps_kind",
        ),
        CheckConstraint(
            "legend_preset_id IS NULL OR color_legend IS NULL",
            name="ck_relationship_maps_legend",
        ),
        CheckConstraint(
            "area_labels IS NULL OR area_labels IN ('every', 'largest')",
            name="ck_relationship_maps_area_labels",
        ),
        CheckConstraint(
            "label_size IN ('small', 'medium', 'large')",
            name="ck_relationship_maps_label_size",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="")
    visibility: Mapped[str] = mapped_column(String(20))
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Spec 36: set on a Document's live mention map (one per Document, gone
    # with it), with how many steps past the first level it follows mentions.
    source_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE", name="fk_relationship_maps_source_document"),
    )
    mention_depth: Mapped[int | None] = mapped_column(SmallInteger)
    # Spec 38: `free` (spec 28) or `geographic`. A geographic map has a flat
    # plane and may have a stored background image.
    kind: Mapped[str] = mapped_column(String(12), default="free", server_default="free")
    plane_width: Mapped[int | None] = mapped_column(Integer)
    plane_height: Mapped[int | None] = mapped_column(Integer)
    background_path: Mapped[str | None] = mapped_column(String(300))
    # Spec 42: every member who sees the map edits its board, not only its
    # creator and the Master; `revision` counts the map's writes, so a board
    # save based on an older one is refused (Decision 7).
    players_can_edit: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))
    # Spec 68: the map's own relation color meanings (`{"red": "Rival"}`), or
    # the Room preset it is linked to, never both (Decision 20).
    color_legend: Mapped[dict[str, str] | None] = mapped_column(JSONB(none_as_null=True))
    legend_preset_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "relationship_map_legend_presets.id",
            ondelete="SET NULL",
            name="fk_relationship_maps_legend_preset",
        ),
        index=True,
    )
    # Spec 77 Decision 5: on a geographic map, where a Document with several
    # areas has its name: `every` area (also when null) or the `largest`.
    area_labels: Mapped[str | None] = mapped_column(String(8))
    # #543: how large a geographic map's names are drawn for everyone.
    label_size: Mapped[str] = mapped_column(String(8), default="medium", server_default="medium")


class RelationshipMapLegendPresetRow(Base):
    """A Room's ready-made color legend (spec 68 Decision 19): maps link to
    it and show its meanings live. Gone with the Room; a map linked to a
    deleted preset keeps a copy of its meanings (Decision 23). Its `kind`
    (spec 77b Decision 8) is `relations`, for free maps, or `areas`, for
    geographic ones; the name is unique per Room and kind."""

    __tablename__ = "relationship_map_legend_presets"
    __table_args__ = (
        UniqueConstraint("room_id", "kind", "name", name="uq_relationship_map_legend_presets_name"),
        CheckConstraint(
            "kind IN ('relations', 'areas')", name="ck_relationship_map_legend_presets_kind"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(60))
    kind: Mapped[str] = mapped_column(String(10), default="relations", server_default="relations")
    entries: Mapped[dict[str, str]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DocumentLinkedMapRow(Base):
    """A free map shown on a Document's page (spec 36 Decision 15): one per
    Document, gone with the Document or the map."""

    __tablename__ = "document_linked_maps"

    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True
    )
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    linked_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    linked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RelationshipMapGrantRow(Base):
    """A member who may see a Selective map besides its creator and the
    Master."""

    __tablename__ = "relationship_map_grants"

    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class RelationshipMapGroupRow(Base):
    """A framed box on a map holding cards (Decision 7); `x`, `y` is its top
    left corner on the board."""

    __tablename__ = "relationship_map_groups"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str | None] = mapped_column(String(80))
    color: Mapped[str] = mapped_column(String(10))
    struck: Mapped[bool] = mapped_column(Boolean, default=False)
    x: Mapped[float]
    y: Mapped[float]
    width: Mapped[float]
    height: Mapped[float]


class RelationshipMapCardRow(Base):
    """A card on a map: a Document or a text card, exactly one of the two. A
    Document is on a map at most once and its card goes with it (`ON DELETE
    CASCADE`, Decision 10); leaving a group (deleted) keeps the card."""

    __tablename__ = "relationship_map_cards"
    __table_args__ = (
        UniqueConstraint("map_id", "document_id", name="uq_relationship_map_cards_document"),
        CheckConstraint(
            "(document_id IS NULL) <> (text IS NULL)", name="ck_relationship_map_cards_kind"
        ),
        CheckConstraint(
            "size IN ('normal', 'large', 'title')", name="ck_relationship_map_cards_size"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_groups.id", ondelete="SET NULL")
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    text: Mapped[str | None] = mapped_column(String(300))
    caption: Mapped[str | None] = mapped_column(String(80))
    # The Document image this card shows instead of the favorite; NULL when
    # that image is deleted (the card falls back to the favorite).
    image_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("document_images.id", ondelete="SET NULL")
    )
    size: Mapped[str] = mapped_column(String(10), default="normal")
    master_only: Mapped[bool] = mapped_column(Boolean, default=False)
    color: Mapped[str] = mapped_column(String(10))
    struck: Mapped[bool] = mapped_column(Boolean, default=False)
    x: Mapped[float]
    y: Mapped[float]


class RelationshipMapArrowRow(Base):
    """An arrow between two ends of a map, each a card or a group (Decision
    5). Deleted with either end. `reverse_label` only on a two-way arrow; each
    label may carry the place along the arrow the editor dragged it to."""

    __tablename__ = "relationship_map_arrows"
    __table_args__ = (
        CheckConstraint(
            "(from_card_id IS NULL) <> (from_group_id IS NULL)",
            name="ck_relationship_map_arrows_from",
        ),
        CheckConstraint(
            "(to_card_id IS NULL) <> (to_group_id IS NULL)", name="ck_relationship_map_arrows_to"
        ),
        CheckConstraint(
            "from_card_id IS DISTINCT FROM to_card_id OR from_card_id IS NULL",
            name="ck_relationship_map_arrows_card_ends_differ",
        ),
        CheckConstraint(
            "from_group_id IS DISTINCT FROM to_group_id OR from_group_id IS NULL",
            name="ck_relationship_map_arrows_group_ends_differ",
        ),
        CheckConstraint(
            "direction IN ('forward', 'both', 'none')", name="ck_relationship_map_arrows_direction"
        ),
        CheckConstraint(
            "reverse_label IS NULL OR direction = 'both'",
            name="ck_relationship_map_arrows_reverse_label",
        ),
        CheckConstraint(
            "label_position IS NULL"
            " OR (label IS NOT NULL AND label_position >= 0 AND label_position <= 1)",
            name="ck_relationship_map_arrows_label_position",
        ),
        CheckConstraint(
            "reverse_label_position IS NULL"
            " OR (reverse_label IS NOT NULL AND reverse_label_position >= 0"
            " AND reverse_label_position <= 1)",
            name="ck_relationship_map_arrows_reverse_label_position",
        ),
        CheckConstraint(
            "label_offset IS NULL"
            " OR (label_position IS NOT NULL AND label_offset >= -2000 AND label_offset <= 2000)",
            name="ck_relationship_map_arrows_label_offset",
        ),
        CheckConstraint(
            "reverse_label_offset IS NULL"
            " OR (reverse_label_position IS NOT NULL AND reverse_label_offset >= -2000"
            " AND reverse_label_offset <= 2000)",
            name="ck_relationship_map_arrows_reverse_label_offset",
        ),
        CheckConstraint(
            "label_past IS NULL OR (label_past >= 0 AND label_past <= 2000)",
            name="ck_relationship_map_arrows_label_past",
        ),
        CheckConstraint(
            "reverse_label_past IS NULL"
            " OR (reverse_label_past >= 0 AND reverse_label_past <= 2000)",
            name="ck_relationship_map_arrows_reverse_label_past",
        ),
        CheckConstraint(
            "bend IS NULL OR (bend >= -5000 AND bend <= 5000)",
            name="ck_relationship_map_arrows_bend",
        ),
        CheckConstraint(
            "line_style IN ('solid', 'dashed', 'dotted')",
            name="ck_relationship_map_arrows_line_style",
        ),
        CheckConstraint(
            "head IN ('filled', 'open', 'dot')",
            name="ck_relationship_map_arrows_head",
        ),
        CheckConstraint(
            "reverse_head IN ('filled', 'open', 'dot')",
            name="ck_relationship_map_arrows_reverse_head",
        ),
        CheckConstraint(
            "from_side IS NULL OR from_side IN ('top', 'right', 'bottom', 'left')",
            name="ck_relationship_map_arrows_from_side",
        ),
        CheckConstraint(
            "to_side IS NULL OR to_side IN ('top', 'right', 'bottom', 'left')",
            name="ck_relationship_map_arrows_to_side",
        ),
        CheckConstraint(
            "label_orientation IN ('horizontal', 'along')",
            name="ck_relationship_map_arrows_label_orientation",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    from_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_cards.id", ondelete="CASCADE")
    )
    from_group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_groups.id", ondelete="CASCADE")
    )
    to_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_cards.id", ondelete="CASCADE")
    )
    to_group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_groups.id", ondelete="CASCADE")
    )
    direction: Mapped[str] = mapped_column(String(10))
    # 120 characters since ticket #500 (60 before).
    label: Mapped[str | None] = mapped_column(String(120))
    reverse_label: Mapped[str | None] = mapped_column(String(120))
    # Where the label sits along the arrow, 0 at `from_end` to 1 at `to_end`;
    # null leaves it to the board's automatic placement.
    label_position: Mapped[float | None] = mapped_column(Float)
    reverse_label_position: Mapped[float | None] = mapped_column(Float)
    # How far the label sits to the side of the arrow, in board pixels
    # (negative to the other side); only with a position.
    label_offset: Mapped[float | None] = mapped_column(Float)
    reverse_label_offset: Mapped[float | None] = mapped_column(Float)
    # How far past the end its position names (0 or 1) the label sits, in
    # board pixels, ticket #519. Not tied to the position by a check: a
    # backend that doesn't know the columns may move the label without them.
    label_past: Mapped[float | None] = mapped_column(Float)
    reverse_label_past: Mapped[float | None] = mapped_column(Float)
    # How far the curve's middle leaves the straight line, in board pixels
    # (positive to the right of the arrow's way); null = the automatic curve.
    bend: Mapped[float | None] = mapped_column(Float)
    # How the line is drawn and the shape of the arrowhead at `to` (`head`)
    # and at `from` (`reverse_head`), ticket #499. The database fills the
    # defaults in for a writer that doesn't know the columns.
    line_style: Mapped[str] = mapped_column(String(10), default="solid", server_default="solid")
    head: Mapped[str] = mapped_column(String(10), default="filled", server_default="filled")
    reverse_head: Mapped[str] = mapped_column(String(10), default="filled", server_default="filled")
    # The side of its card or group each end is fixed to (null = the board
    # picks the point) and how both labels are turned, ticket #500.
    from_side: Mapped[str | None] = mapped_column(String(10))
    to_side: Mapped[str | None] = mapped_column(String(10))
    label_orientation: Mapped[str] = mapped_column(
        String(10), default="horizontal", server_default="horizontal"
    )
    color: Mapped[str] = mapped_column(String(10))
    master_only: Mapped[bool] = mapped_column(Boolean, default=False)


class RelationshipMapLostArrowRow(Base):
    """An arrow deleted with a card or group by someone who couldn't see it,
    kept for a day so it comes back when that card or group does (ticket
    #508). Backend only: no route returns it or says it exists. The ends are
    cards and groups that may be gone, so nothing references those. `content` is
    the arrow's columns besides its id and map
    (`relationship_maps_repo._arrow_columns`)."""

    __tablename__ = "relationship_map_lost_arrows"

    # With the arrow's own id, which it takes back: the same id lost on
    # another map is another row.
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), primary_key=True
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    # The Documents its ends showed, null for a text card or a group; the
    # arrow can't come back without them, so it goes when they are deleted.
    from_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    to_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    from_master_only: Mapped[bool] = mapped_column(Boolean)
    to_master_only: Mapped[bool] = mapped_column(Boolean)
    # Who deleted the end: a group's id brings the arrow back only for them
    # or a Master (ticket #510). Null = not known, kept before the column.
    lost_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    lost_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class RelationshipMapAreaRow(Base):
    """An area of a geographic map (spec 38 Decision 3): a closed shape of
    `points` (a list of `[x, y]`), bound to a Document or plain. A Document
    may have several areas on a map, all of one color, but never also a pin
    (spec 77, checked by `plan_geo_board_edit`); its areas go with it
    (`ON DELETE CASCADE`)."""

    __tablename__ = "relationship_map_areas"
    __table_args__ = (
        CheckConstraint(
            "(document_id IS NULL) = (name IS NOT NULL)", name="ck_relationship_map_areas_kind"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str | None] = mapped_column(String(80))
    subtitle: Mapped[str | None] = mapped_column(String(80))
    note: Mapped[str | None] = mapped_column(String(500))
    points: Mapped[list[list[float]]] = mapped_column(JSONB)
    color: Mapped[str] = mapped_column(String(10))
    dashed: Mapped[bool] = mapped_column(Boolean, default=False)
    filled: Mapped[bool] = mapped_column(Boolean, default=True)
    master_only: Mapped[bool] = mapped_column(Boolean, default=False)


class RelationshipMapPinRow(Base):
    """A pin of a geographic map (spec 38 Decision 4): a point bound to a
    Document or plain, with the side its label is written on."""

    __tablename__ = "relationship_map_pins"
    __table_args__ = (
        UniqueConstraint("map_id", "document_id", name="uq_relationship_map_pins_document"),
        CheckConstraint(
            "(document_id IS NULL) = (name IS NOT NULL)", name="ck_relationship_map_pins_kind"
        ),
        CheckConstraint(
            "label_side IN ('left', 'right', 'above', 'below')",
            name="ck_relationship_map_pins_label_side",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str | None] = mapped_column(String(80))
    note: Mapped[str | None] = mapped_column(String(500))
    x: Mapped[float]
    y: Mapped[float]
    label_side: Mapped[str] = mapped_column(String(6), default="right")
    color: Mapped[str] = mapped_column(String(10))
    master_only: Mapped[bool] = mapped_column(Boolean, default=False)


class RelationshipMapLinkRow(Base):
    """A link between two ends of a geographic map, each an area or a pin
    (spec 38 Decision 5). Deleted with either end. Same label rules as a free
    board's arrow (`RelationshipMapArrowRow`)."""

    __tablename__ = "relationship_map_links"
    __table_args__ = (
        CheckConstraint(
            "(from_area_id IS NULL) <> (from_pin_id IS NULL)",
            name="ck_relationship_map_links_from",
        ),
        CheckConstraint(
            "(to_area_id IS NULL) <> (to_pin_id IS NULL)", name="ck_relationship_map_links_to"
        ),
        CheckConstraint(
            "from_area_id IS DISTINCT FROM to_area_id OR from_area_id IS NULL",
            name="ck_relationship_map_links_area_ends_differ",
        ),
        CheckConstraint(
            "from_pin_id IS DISTINCT FROM to_pin_id OR from_pin_id IS NULL",
            name="ck_relationship_map_links_pin_ends_differ",
        ),
        CheckConstraint(
            "direction IN ('forward', 'both', 'none')", name="ck_relationship_map_links_direction"
        ),
        CheckConstraint(
            "reverse_label IS NULL OR direction = 'both'",
            name="ck_relationship_map_links_reverse_label",
        ),
        CheckConstraint(
            "label_position IS NULL"
            " OR (label IS NOT NULL AND label_position >= 0 AND label_position <= 1)",
            name="ck_relationship_map_links_label_position",
        ),
        CheckConstraint(
            "reverse_label_position IS NULL"
            " OR (reverse_label IS NOT NULL AND reverse_label_position >= 0"
            " AND reverse_label_position <= 1)",
            name="ck_relationship_map_links_reverse_label_position",
        ),
        CheckConstraint(
            "label_offset IS NULL"
            " OR (label_position IS NOT NULL AND label_offset >= -2000 AND label_offset <= 2000)",
            name="ck_relationship_map_links_label_offset",
        ),
        CheckConstraint(
            "reverse_label_offset IS NULL"
            " OR (reverse_label_position IS NOT NULL AND reverse_label_offset >= -2000"
            " AND reverse_label_offset <= 2000)",
            name="ck_relationship_map_links_reverse_label_offset",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    map_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_maps.id", ondelete="CASCADE"), index=True
    )
    from_area_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_areas.id", ondelete="CASCADE")
    )
    from_pin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_pins.id", ondelete="CASCADE")
    )
    to_area_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_areas.id", ondelete="CASCADE")
    )
    to_pin_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("relationship_map_pins.id", ondelete="CASCADE")
    )
    direction: Mapped[str] = mapped_column(String(10))
    label: Mapped[str | None] = mapped_column(String(60))
    reverse_label: Mapped[str | None] = mapped_column(String(60))
    bend: Mapped[float | None] = mapped_column(Float)
    label_position: Mapped[float | None] = mapped_column(Float)
    reverse_label_position: Mapped[float | None] = mapped_column(Float)
    label_offset: Mapped[float | None] = mapped_column(Float)
    reverse_label_offset: Mapped[float | None] = mapped_column(Float)
    color: Mapped[str] = mapped_column(String(10))
    master_only: Mapped[bool] = mapped_column(Boolean, default=False)


class SessionZeroRow(Base):
    """A Room's Session 0 (spec 46), created when a member first starts it.
    `revision` counts the writes every member sees (drafts excluded,
    Decision 3), for the live updates. The one shared timer lives here
    (Decision 4)."""

    __tablename__ = "session_zero"

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), primary_key=True
    )
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))
    timer_duration_s: Mapped[int | None] = mapped_column(Integer)
    timer_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    timer_paused_remaining_s: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroRoundRow(Base):
    """A round of the Retro board: Session 0, then each Session 0.5 (spec 46
    Decision 16). One open round (no `closed_at`) per Room."""

    __tablename__ = "session_zero_rounds"
    __table_args__ = (
        # Spec 60: a Section's tool round is not a session, so only the
        # sessions are numbered and only one of them is open.
        Index(
            "uq_session_zero_rounds_number",
            "room_id",
            "number",
            unique=True,
            postgresql_where=text("section_id IS NULL"),
        ),
        Index(
            "uq_session_zero_rounds_open",
            "room_id",
            unique=True,
            postgresql_where=text("closed_at IS NULL AND section_id IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    number: Mapped[int] = mapped_column(Integer)
    title: Mapped[str | None] = mapped_column(String(100))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Spec 47 Decision 4: the step of its chain the table is on.
    current_module_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_modules.id", ondelete="SET NULL", use_alter=True),
    )
    # Spec 60: set on a Section's tool round, which holds the tool block's
    # one module, outside every session; its `current_module_id` is set
    # while the Players see the tool.
    section_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_sections.id", ondelete="CASCADE"), index=True
    )


class SessionZeroModuleRow(Base):
    """A step of a round's chain (spec 47 Decision 1): a Retro board, the
    Lines & Veils board, Stars and Wishes, Questions, a DDI, polls (spec
    53). Its columns go with it."""

    __tablename__ = "session_zero_modules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    round_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_rounds.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(20))
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Spec 47_2, a Questions module's settings: the Tag its Documents get,
    # whether every member reads the answers, and whether Players create
    # their Documents even where the Room doesn't let them (D-13, Q7).
    tag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="SET NULL")
    )
    answers_revealed: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    players_bypass_creation_rule: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true")
    )
    # Spec 47_3: a DDI module's Document; its acceptances go when it changes.
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL")
    )
    # Spec 82: a Retro module shows Lines & Veils beside it and promotes
    # into it; off, it is a plain brainstorming board.
    lines_veils_linked: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true")
    )


class SessionZeroAcceptanceRow(Base):
    """A Player's "I have read and accept" on a DDI module (spec 47
    Decision 8), at `accepted_at`: a later revision of the Document makes
    it out of date."""

    __tablename__ = "session_zero_acceptances"

    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_modules.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, index=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroQuestionRow(Base):
    """A question of a Questions module (spec 47 Decision 9) and where its
    answer goes in the Player's Document; `tag_id` for a `document` one."""

    __tablename__ = "session_zero_questions"
    __table_args__ = (
        CheckConstraint(
            "target IN ('name', 'subtitle', 'description', 'note', 'document', 'none')",
            name="ck_session_zero_questions_target",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_modules.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(String(200))
    hint: Mapped[str | None] = mapped_column(String(300))
    target: Mapped[str] = mapped_column(String(20))
    tag_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroAnswerRow(Base):
    """A Player's answer to a question (spec 47 Decision 10): theirs and the
    Master's to read until the Master reveals them; `note_private` on a
    Note answer makes its Note Private (Q3)."""

    __tablename__ = "session_zero_answers"

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_questions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, index=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    body: Mapped[str] = mapped_column(Text)
    note_private: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroAnswerDocumentRow(Base):
    """A Document made from a Player's answers (spec 47 Decision 11): their
    main one (`question_id` null) or a "New Document" question's. One each
    per Player and module; deleting the Document lets them make it again."""

    __tablename__ = "session_zero_answer_documents"
    __table_args__ = (
        Index(
            "uq_session_zero_answer_documents_main",
            "module_id",
            "user_id",
            unique=True,
            postgresql_where=text("question_id IS NULL"),
        ),
        Index(
            "uq_session_zero_answer_documents_extra",
            "module_id",
            "user_id",
            "question_id",
            unique=True,
            postgresql_where=text("question_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_modules.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_questions.id", ondelete="CASCADE")
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroPollRow(Base):
    """A poll of a Poll module (spec 53 Decision 2) with its settings:
    votes per person, whether the Master votes, who sees who voted what, a
    live or secret tally (`revealed` once the Master shows a secret one)."""

    __tablename__ = "session_zero_polls"
    __table_args__ = (
        CheckConstraint(
            "voters_visible IN ('master', 'everyone', 'nobody')",
            name="ck_session_zero_polls_voters_visible",
        ),
        CheckConstraint("results IN ('live', 'hidden')", name="ck_session_zero_polls_results"),
        CheckConstraint("max_choices >= 1", name="ck_session_zero_polls_max_choices"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_modules.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(String(200))
    hint: Mapped[str | None] = mapped_column(String(300))
    max_choices: Mapped[int] = mapped_column(SmallInteger, default=1, server_default=text("1"))
    master_votes: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    voters_visible: Mapped[str] = mapped_column(
        String(10), default="master", server_default=text("'master'")
    )
    results: Mapped[str] = mapped_column(String(10), default="live", server_default=text("'live'"))
    revealed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroPollOptionRow(Base):
    """A choice of a poll (spec 53 Decision 2); its votes go with it."""

    __tablename__ = "session_zero_poll_options"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    poll_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_polls.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(String(200))
    # Spec 54 Decision 1: Markdown with mentions, up to 2000 characters.
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class SessionZeroPollVoteRow(Base):
    """A member's vote for one choice (spec 53 Decision 4); a poll with
    more votes per person holds one row per choice."""

    __tablename__ = "session_zero_poll_votes"

    option_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_poll_options.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, index=True)
    poll_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_polls.id", ondelete="CASCADE"), index=True
    )
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroColumnRow(Base):
    """A column: of a round's module, a Retro one (titled by the Master) or
    one of the two fixed Stars and Wishes ones (spec 47 Decision 7); or one
    of the three fixed Lines & Veils columns (no round, no module, a
    `kind`; spec 46 Decision 10)."""

    __tablename__ = "session_zero_columns"
    __table_args__ = (
        CheckConstraint(
            "(round_id IS NOT NULL AND module_id IS NOT NULL"
            " AND (kind IS NULL OR kind IN ('stars', 'wishes')))"
            " OR (round_id IS NULL AND module_id IS NULL AND kind IN ('must', 'lines', 'veils'))",
            name="ck_session_zero_columns_board",
        ),
        Index(
            "uq_session_zero_columns_kind",
            "room_id",
            "kind",
            unique=True,
            postgresql_where=text("round_id IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE"), index=True
    )
    round_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_rounds.id", ondelete="CASCADE")
    )
    module_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_modules.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str | None] = mapped_column(String(10))
    # Spec 82 Decision 6: `Text`, the length is the domain's
    # `MAX_COLUMN_TITLE_LENGTH`.
    title: Mapped[str] = mapped_column(Text, default="")
    position: Mapped[int] = mapped_column(Integer)
    # Spec 46c Decision 5: a `MapColor`. The Lines & Veils columns take
    # theirs from `kind` instead.
    color: Mapped[str] = mapped_column(
        String(10), default="default", server_default=text("'default'")
    )


class SessionZeroGroupRow(Base):
    """A group of related post-its in one Retro column (spec 46c Decision 9),
    made by the Master, or by a Player of their own post-its (spec 46d Q2).
    Goes with its column; its post-its are ungrouped
    when it is deleted."""

    __tablename__ = "session_zero_groups"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE"), index=True
    )
    column_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_columns.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str | None] = mapped_column(String(60))
    # Spec 46d Decision 7: its place among its column's post-its in no group.
    position: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroCardRow(Base):
    """A post-it (spec 46). A draft has no `published_at` and exists for its
    author only. A Lines & Veils copy points at its Retro original while it
    exists and records who promoted it; it carries the original's author and
    anonymity (Decisions 2 and 7). Goes with its column."""

    __tablename__ = "session_zero_cards"
    __table_args__ = (
        UniqueConstraint("source_card_id", "column_id", name="uq_session_zero_cards_copy"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero.room_id", ondelete="CASCADE"), index=True
    )
    column_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_columns.id", ondelete="CASCADE"), index=True
    )
    author_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), index=True)
    body: Mapped[str] = mapped_column(Text)
    anonymous: Mapped[bool] = mapped_column(Boolean, default=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    source_card_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_cards.id", ondelete="SET NULL")
    )
    promoted_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    # Spec 46c Decision 9.
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("session_zero_groups.id", ondelete="SET NULL"), index=True
    )
    # Spec 46d Decision 7: its place in its group, or, in none, among its
    # column's post-its in no group and its groups.
    position: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class SessionZeroCardReactionRow(Base):
    """One member's emoji on a published post-it (spec 46 Decision 5), like
    `comment_reactions`."""

    __tablename__ = "session_zero_card_reactions"

    card_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_cards.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    emoji: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RoomSectionRow(Base):
    """A card of the Room's landing page (spec 55): a custom Section, a page
    of blocks the Master composes, or one of the page cards that open the
    Documents, Maps or Session 0 page. Every member sees every Section
    (spec 55 Decision 2)."""

    __tablename__ = "room_sections"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('custom', 'page_documents', 'page_maps', 'page_session_zero', 'page_clocks')",
            name="ck_room_sections_kind",
        ),
        # A page card left untitled shows its name in the viewer's language;
        # a custom Section always has a title.
        CheckConstraint("kind <> 'custom' OR title IS NOT NULL", name="ck_room_sections_title"),
        Index(
            "uq_room_sections_page_kind",
            "room_id",
            "kind",
            unique=True,
            postgresql_where=text("kind <> 'custom'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str | None] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="", server_default=text("''"))
    # A Storage path, like `rooms.image_path`.
    image_path: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class RoomSectionBlockRow(Base):
    """One source of a custom Section (spec 55): the Documents with some Tags,
    the Room's maps (of one kind, or all), or some Session 0 features in the
    Master's order."""

    __tablename__ = "room_section_blocks"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('documents', 'maps', 'session_zero', 'tool', 'clocks')",
            name="ck_room_section_blocks_kind",
        ),
        CheckConstraint(
            "NOT all_clocks OR kind = 'clocks'", name="ck_room_section_blocks_all_clocks"
        ),
        CheckConstraint(
            "(kind = 'tool') = (module_id IS NOT NULL)", name="ck_room_section_blocks_module"
        ),
        CheckConstraint(
            "map_kind IS NULL OR kind = 'maps'", name="ck_room_section_blocks_map_kind"
        ),
        CheckConstraint(
            "(kind = 'session_zero') = (cardinality(features) > 0)",
            name="ck_room_section_blocks_features",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    section_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_sections.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(20))
    heading: Mapped[str | None] = mapped_column(String(100))
    map_kind: Mapped[str | None] = mapped_column(String(12))
    features: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), default=list, server_default=text("'{}'")
    )
    # Spec 60: a tool block's Session 0 step, in its Section's tool round.
    module_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("session_zero_modules.id", ondelete="CASCADE"),
        unique=True,
        index=True,
    )
    # Spec 60 Decision 9b: the block opens folded.
    collapsed: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # Spec 61 Decision 18: a Clocks block follows every open clock of the
    # Room, in the Clocks page's order, instead of its chips.
    all_clocks: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))


class RoomSectionBlockTagRow(Base):
    """A Tag a Documents block filters by: a Document shows when it carries
    all of them."""

    __tablename__ = "room_section_block_tags"

    block_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("room_section_blocks.id", ondelete="CASCADE"),
        primary_key=True,
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class RoomSectionBlockGroupRow(Base):
    """A sub-section of a Documents block (spec 55 Decision 15): a single Tag
    or a combination, like a Main item; its Tags are in
    `room_section_block_group_tags`."""

    __tablename__ = "room_section_block_groups"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    block_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_section_blocks.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)


class RoomSectionBlockGroupTagRow(Base):
    """Links a block's group to one of its Tags."""

    __tablename__ = "room_section_block_group_tags"

    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("room_section_block_groups.id", ondelete="CASCADE"),
        primary_key=True,
    )
    tag_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True
    )


# --- Clocks (spec 61) ---------------------------------------------------------


class RoomClockRulesRow(Base):
    """A Room's clock rules (spec 61 Decision 1): who opens a clock, who marks
    it, whether marks can be undone. No row means the defaults ("Semplice")."""

    __tablename__ = "room_clock_rules"
    __table_args__ = (
        CheckConstraint(
            "open_policy IN ('master', 'everyone', 'propose')",
            name="ck_room_clock_rules_open_policy",
        ),
        CheckConstraint(
            "mark_policy IN ('master', 'master_and_creator', 'everyone')",
            name="ck_room_clock_rules_mark_policy",
        ),
    )

    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), primary_key=True
    )
    open_policy: Mapped[str] = mapped_column(String(10))
    mark_policy: Mapped[str] = mapped_column(String(20))
    allow_unmark: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RoomClockLabelRow(Base):
    """A free label of the Room's clocks (Decision 1), its name unique in the
    Room whatever the case."""

    __tablename__ = "room_clock_labels"
    __table_args__ = (
        Index("uq_room_clock_labels_name", "room_id", text("lower(name)"), unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(30))
    color: Mapped[str] = mapped_column(String(10))
    position: Mapped[int] = mapped_column(Integer)


class RoomClockMarkKindRow(Base):
    """A kind of mark the Master defined (Decision 1): its name, colour and
    who may use it."""

    __tablename__ = "room_clock_mark_kinds"
    __table_args__ = (
        CheckConstraint(
            "who IN ('master', 'players', 'everyone')", name="ck_room_clock_mark_kinds_who"
        ),
        Index("uq_room_clock_mark_kinds_name", "room_id", text("lower(name)"), unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(30))
    color: Mapped[str] = mapped_column(String(10))
    who: Mapped[str] = mapped_column(String(10))
    position: Mapped[int] = mapped_column(Integer)


class RoomClockTemplateRow(Base):
    """A clock's settings the Master saved as a template (Decision 3)."""

    __tablename__ = "room_clock_templates"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    settings: Mapped[dict[str, Any]] = mapped_column(JSONB)
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RoomClockGroupRow(Base):
    """A group of clocks (Decision 11): free, race, turn or sequence. An
    ended race or turn keeps its `result`."""

    __tablename__ = "room_clock_groups"
    __table_args__ = (
        CheckConstraint(
            "mode IN ('free', 'race', 'turn', 'sequence')", name="ck_room_clock_groups_mode"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    mode: Mapped[str] = mapped_column(String(10))
    position: Mapped[int] = mapped_column(Integer)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))


class RoomClockRow(Base):
    """A clock of a Room (Decisions 4-6): its settings, how many segments are
    filled (the sum of its live marks, clamped), its state and visibility
    (the Comment levels with `created_by` as the Owner, Decision 15).
    `consequence` is the Master's only. Its group and Document may go; it
    stays."""

    __tablename__ = "room_clocks"
    __table_args__ = (
        CheckConstraint("segments >= 2 AND segments <= 16", name="ck_room_clocks_segments"),
        CheckConstraint("filled >= 0 AND filled <= segments", name="ck_room_clocks_filled"),
        CheckConstraint(
            "state IN ('proposed', 'open', 'closed', 'lapsed')", name="ck_room_clocks_state"
        ),
        CheckConstraint(
            "mark_policy IS NULL OR mark_policy IN ('master', 'master_and_creator', 'everyone')",
            name="ck_room_clocks_mark_policy",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    room_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, default="", server_default=text("''"))
    segments: Mapped[int] = mapped_column(SmallInteger)
    filled: Mapped[int] = mapped_column(SmallInteger, default=0, server_default=text("0"))
    color: Mapped[str] = mapped_column(String(10))
    stage_labels: Mapped[list[str]] = mapped_column(
        ARRAY(String(60)), default=list, server_default=text("'{}'")
    )
    closing_condition: Mapped[str | None] = mapped_column(String(140))
    consequence: Mapped[str | None] = mapped_column(Text)
    forward_only: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    # None follows the Room's rule (Decision 6).
    mark_policy: Mapped[str | None] = mapped_column(String(20))
    state: Mapped[str] = mapped_column(String(10))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clock_groups.id", ondelete="SET NULL"), index=True
    )
    group_position: Mapped[int | None] = mapped_column(Integer)
    # A turn group's decisive clock carries its outcome (Decision 11).
    decisive_label: Mapped[str | None] = mapped_column(String(30))
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("documents.id", ondelete="SET NULL"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    visibility: Mapped[str] = mapped_column(String(20))
    created_by: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))


class RoomClockGrantRow(Base):
    """A member who may see a Selective clock besides its creator and the
    Master."""

    __tablename__ = "room_clock_grants"

    clock_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clocks.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)


class RoomClockLabelLinkRow(Base):
    """A label a clock carries, in the clock's order."""

    __tablename__ = "room_clock_label_links"

    clock_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clocks.id", ondelete="CASCADE"), primary_key=True
    )
    label_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("room_clock_labels.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    position: Mapped[int] = mapped_column(Integer)


class RoomClockMarkRow(Base):
    """One mark (Decision 9): the segments it actually moved (`delta`, after
    the clamp), by whom, of which kind; `undone_at` once it was taken back."""

    __tablename__ = "room_clock_marks"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    clock_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clocks.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    kind_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clock_mark_kinds.id", ondelete="SET NULL")
    )
    delta: Mapped[int] = mapped_column(SmallInteger)
    note: Mapped[str | None] = mapped_column(String(200))
    undone_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RoomClockEventRow(Base):
    """A line of a clock's history (Decision 10): a mark, an undo, a state or
    settings change, with who did it."""

    __tablename__ = "room_clock_events"
    __table_args__ = (Index("ix_room_clock_events_clock_created", "clock_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    clock_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clocks.id", ondelete="CASCADE")
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    action: Mapped[str] = mapped_column(String(20))
    details: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RoomSectionBlockClockRow(Base):
    """A chip of a Clocks block (Decision 18): one clock or one group, in the
    block's order. Gone with the block, the clock or the group."""

    __tablename__ = "room_section_block_clocks"
    __table_args__ = (
        CheckConstraint(
            "(clock_id IS NULL) <> (group_id IS NULL)", name="ck_room_section_block_clocks_one"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    block_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_section_blocks.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    clock_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clocks.id", ondelete="CASCADE"), index=True
    )
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("room_clock_groups.id", ondelete="CASCADE"), index=True
    )
