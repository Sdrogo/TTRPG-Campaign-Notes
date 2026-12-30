import io

import pytest
from PIL import Image

from app.domain.images import (
    AVATAR_DIMENSION,
    MAX_DIMENSION,
    MAX_INPUT_BYTES,
    MAX_INPUT_PIXELS,
    ImageTooLargeError,
    InvalidImageError,
    normalize_image,
    small_copy,
)


def _encode(size: tuple[int, int], image_format: str, mode: str = "RGB") -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, size, color=0).save(buffer, format=image_format)
    return buffer.getvalue()


def _decode(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data))


def test_large_image_is_scaled_down_to_the_max_dimension() -> None:
    result = normalize_image(_encode((4000, 2000), "PNG"))

    assert (result.width, result.height) == (MAX_DIMENSION, MAX_DIMENSION // 2)
    decoded = _decode(result.data)
    assert decoded.format == "WEBP"
    assert decoded.size == (MAX_DIMENSION, MAX_DIMENSION // 2)


def test_small_image_keeps_its_size_but_is_reencoded() -> None:
    result = normalize_image(_encode((300, 200), "JPEG"))

    assert (result.width, result.height) == (300, 200)
    assert result.content_type == "image/webp"
    assert result.extension == ".webp"


def test_transparency_is_preserved() -> None:
    result = normalize_image(_encode((64, 64), "PNG", mode="RGBA"))
    assert _decode(result.data).mode == "RGBA"


def test_palette_gif_is_accepted() -> None:
    result = normalize_image(_encode((64, 64), "GIF", mode="P"))
    assert _decode(result.data).format == "WEBP"


def test_non_image_bytes_are_rejected() -> None:
    with pytest.raises(InvalidImageError):
        normalize_image(b"%PDF-1.7 definitely not an image")


def test_unsupported_image_format_is_rejected() -> None:
    with pytest.raises(InvalidImageError):
        normalize_image(_encode((10, 10), "BMP"))


def test_oversized_input_is_rejected_before_decoding() -> None:
    with pytest.raises(ImageTooLargeError):
        normalize_image(b"\0" * (MAX_INPUT_BYTES + 1))


# A pixel count over the limit is rejected even when the file itself is
# small (a solid color compresses to almost nothing).
def test_oversized_pixel_count_is_rejected_even_in_a_small_file() -> None:
    width = 10_000
    height = MAX_INPUT_PIXELS // width + 1
    data = _encode((width, height), "PNG")
    assert len(data) < MAX_INPUT_BYTES

    with pytest.raises(ImageTooLargeError):
        normalize_image(data)


def test_square_mode_center_crops_and_downscales() -> None:
    result = normalize_image(_encode((3000, 2000), "PNG"), AVATAR_DIMENSION, square=True)

    assert (result.width, result.height) == (AVATAR_DIMENSION, AVATAR_DIMENSION)
    assert _decode(result.data).size == (AVATAR_DIMENSION, AVATAR_DIMENSION)


def test_square_mode_never_upscales_a_small_image() -> None:
    result = normalize_image(_encode((300, 120), "JPEG"), AVATAR_DIMENSION, square=True)
    assert (result.width, result.height) == (120, 120)


def test_square_mode_accepts_palette_images() -> None:
    result = normalize_image(_encode((64, 32), "GIF", mode="P"), AVATAR_DIMENSION, square=True)
    assert (result.width, result.height) == (32, 32)


# Ticket #534: a card crops the image to cover it, so the copy covers the card's
# 480x640 px whatever its shape, and is no larger than that takes.
@pytest.mark.parametrize(
    ("size", "copy"),
    [
        ((1920, 1080), (1138, 640)),  # landscape: the height counts
        ((1080, 1620), (480, 720)),  # portrait: the width counts
        ((900, 900), (640, 640)),
        ((1920, 700), (1755, 640)),
        ((500, 1900), (480, 1824)),
    ],
)
def test_the_small_copy_just_covers_a_card(size: tuple[int, int], copy: tuple[int, int]) -> None:
    small = small_copy(_encode(size, "PNG"))

    assert small is not None
    assert (small.width, small.height) == copy


@pytest.mark.parametrize("size", [(1920, 640), (480, 1500), (300, 200)])
def test_an_image_that_barely_covers_a_card_needs_no_copy(size: tuple[int, int]) -> None:
    assert small_copy(_encode(size, "PNG")) is None
