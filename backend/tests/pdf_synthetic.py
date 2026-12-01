"""A large, deterministic Room for the Room PDF's golden test and benchmark
(spec 80): chapters of Documents from one line to several pages, mentions
between them, Notes, Comments and images. Plain data, no database."""

import random
from pathlib import Path

from manual_fixtures import (
    ALICE,
    LABELS,
    MARA,
    T0,
    comment,
    document,
    image,
    make_export,
    note,
    uid,
)
from PIL import Image

from app.domain.export import Export, ExportMember, ExportTag, MentionSpan, Span, TextSpan
from app.domain.manual import (
    Manual,
    ManualOptions,
    build_manual,
    with_image_urls,
)
from app.domain.mentions import MentionKind

_WORDS = (
    "castle moon river ancient guard secret oath lantern ember hollow "
    "raven iron crown whisper stone harbor wolf candle marsh bell "
    "keep shadow merchant silver tower pilgrim storm ash vault"
).split()


def _sentence(rng: random.Random, words: int) -> str:
    return " ".join(rng.choice(_WORDS) for _ in range(words)).capitalize() + "."


def _paragraphs(rng: random.Random, count: int) -> str:
    return "\n\n".join(_sentence(rng, rng.randint(15, 45)) for _ in range(count))


def synthetic_export(
    documents: int = 40, chapters: int = 4, seed: int = 7, first_chapter_share: int = 0
) -> Export:
    """`documents` Documents spread over `chapters` Main Tags. About a third
    are one line, a third a few paragraphs with a Note, a third long (several
    pages) with Notes and Comments; each mentions another Document, and every
    fifth has an image. With `first_chapter_share` (a percentage), that share of
    the Documents goes to the first chapter, as in a Room with one huge chapter."""
    rng = random.Random(seed)
    tag_ids = [uid(1000 + n) for n in range(chapters)]
    ids = [uid(2000 + n) for n in range(documents)]
    built = []
    for n, doc_id in enumerate(ids):
        size = n % 3
        other = ids[(n * 7 + 3) % documents]
        spans: list[Span] = [
            TextSpan(_paragraphs(rng, (1, 4, 14)[size]) + "\n\nSee "),
            MentionSpan(MentionKind.DOCUMENT, other, f"Doc {(n * 7 + 3) % documents}"),
            TextSpan("."),
        ]
        notes = tuple(
            note(n * 10 + k, f"Note {k}", TextSpan(_paragraphs(rng, 2))) for k in range(size)
        )
        comments = tuple(
            comment(n * 10 + k, (MARA, ALICE)[k % 2], _sentence(rng, 25)) for k in range(size * 2)
        )
        images = (image(n, favorite=True),) if n % 5 == 0 else ()
        built.append(
            document(
                doc_id,
                f"Doc {n}",
                (tag_ids[0 if n * 37 % 100 < first_chapter_share else n % chapters],),
                description=tuple(spans),
                notes=notes,
                comments=comments,
                images=images,
            )
        )
    return make_export(
        tags=[ExportTag(tag, f"Chapter {i}", None) for i, tag in enumerate(tag_ids)],
        main_items=[(tag,) for tag in tag_ids],
        documents=built,
        visible_documents={d.id: d.name for d in built},
        members=[ExportMember(MARA, "Mara"), ExportMember(ALICE, "Alice")],
    )


def synthetic_manual(
    media_dir: Path,
    documents: int = 40,
    include_comments: bool = True,
    first_chapter_share: int = 0,
) -> Manual:
    """The manual of `synthetic_export` with its images as JPEG files in
    `media_dir`, as the job leaves them."""
    manual = build_manual(
        synthetic_export(documents, first_chapter_share=first_chapter_share),
        ManualOptions(include_comments=include_comments),
        LABELS,
    )
    mapped: dict[str, str] = {}
    for number, url in enumerate(sorted(manual.image_urls)):
        path = media_dir / f"{number}.jpg"
        Image.effect_noise((900, 600), 40).convert("RGB").save(path, "JPEG", quality=75)
        mapped[url] = path.as_uri()
    return with_image_urls(manual, mapped)


__all__ = ["synthetic_export", "synthetic_manual", "T0"]
