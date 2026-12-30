"""The image pipeline's rules: which files are accepted, and how every stored
image is resized and re-encoded. Pure Pillow, no I/O."""

import io
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

from app.domain.errors import DomainError

# Input guards: reject before decoding anything expensive.
MAX_INPUT_BYTES = 20 * 1024 * 1024
MAX_INPUT_PIXELS = 50_000_000
ALLOWED_INPUT_FORMATS = {"PNG", "JPEG", "WEBP", "GIF"}

# Output: every stored image is re-encoded, so a Document image is never
# larger than it needs to be to display (the feature spec: "if a file is
# too big we should scale it down"). Re-encoding also strips EXIF
# metadata such as GPS location from uploaded photos.
MAX_DIMENSION = 1920
OUTPUT_FORMAT = "WEBP"
OUTPUT_EXTENSION = ".webp"
OUTPUT_CONTENT_TYPE = "image/webp"
OUTPUT_QUALITY = 82

# A Document image also gets a small copy for the lists (ticket #534), just large
# enough to cover this box, width by height: what a card fills on a dense phone
# screen. A cap on the longest side would not do: a card crops a landscape
# image to its height, which would come out too low and look soft.
SMALL_BOX = (480, 640)

# Avatars are always shown as small circles, so they're cropped to a square
# and stored far smaller than a Document image.
AVATAR_DIMENSION = 512


class InvalidImageError(DomainError):
    """The data isn't an image in a supported format."""


class ImageTooLargeError(DomainError):
    """The file or its pixel count is over the input limits."""


@dataclass(frozen=True)
class NormalizedImage:
    """An image ready for Storage: the re-encoded bytes, their content type and
    file extension, and the final size."""

    data: bytes
    content_type: str
    extension: str
    width: int
    height: int


@dataclass(frozen=True)
class DocumentImageFiles:
    """What a Document image stores: the full file and its small copy, None when
    the full one is already that small and serves as both."""

    full: NormalizedImage
    small: NormalizedImage | None

    @property
    def small_extension(self) -> str | None:
        """The small copy's file extension, None without a copy."""
        return self.small.extension if self.small is not None else None


def normalize_image(
    data: bytes, max_dimension: int = MAX_DIMENSION, square: bool = False
) -> NormalizedImage:
    """The one stored file of an image; see `_decode` for the rules."""
    return _encode(_decode(data, max_dimension, square))


def normalize_document_image(data: bytes) -> DocumentImageFiles:
    """`normalize_image` for a Document image, with its small copy. Decoded
    once, and the copy is made from the pixels rather than from the encoded
    file, so it loses nothing twice."""
    image = _decode(data)
    return DocumentImageFiles(full=_encode(image), small=_small(image))


def small_copy(data: bytes) -> NormalizedImage | None:
    """The small copy of an image already stored, None when it needs none."""
    return _small(_decode(data))


def _small(image: Image.Image) -> NormalizedImage | None:
    scale = max(SMALL_BOX[0] / image.width, SMALL_BOX[1] / image.height)
    if scale >= 1:
        return None
    size = (round(image.width * scale), round(image.height * scale))
    return _encode(image.resize(size, Image.Resampling.LANCZOS))


def _decode(data: bytes, max_dimension: int = MAX_DIMENSION, square: bool = False) -> Image.Image:
    """Validates that `data` really is a supported image (by content, not
    by filename), downscales it so its longest side is at most
    `max_dimension`, ready to re-encode as WebP. With `square`, the image is
    first center-cropped to a square (avatars). Animated GIFs keep only
    their first frame."""
    if len(data) > MAX_INPUT_BYTES:
        raise ImageTooLargeError("errors.image.tooLarge", mb=MAX_INPUT_BYTES // (1024 * 1024))

    try:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ALLOWED_INPUT_FORMATS:
                raise InvalidImageError("errors.image.unsupportedFormat", format=source.format)
            if source.width * source.height > MAX_INPUT_PIXELS:
                raise ImageTooLargeError("errors.image.dimensionsTooLarge")

            image = ImageOps.exif_transpose(source)
            if square:
                side = min(image.width, image.height, max_dimension)
                image = ImageOps.fit(image, (side, side), Image.Resampling.LANCZOS)
            else:
                image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
            if image.mode not in ("RGB", "RGBA"):
                has_alpha = image.mode in ("LA", "PA") or "transparency" in image.info
                image = image.convert("RGBA" if has_alpha else "RGB")
            image.load()
            return image
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise InvalidImageError("errors.image.invalidFile") from exc


def _encode(image: Image.Image) -> NormalizedImage:
    output = io.BytesIO()
    image.save(output, format=OUTPUT_FORMAT, quality=OUTPUT_QUALITY, method=4)
    return NormalizedImage(
        data=output.getvalue(),
        content_type=OUTPUT_CONTENT_TYPE,
        extension=OUTPUT_EXTENSION,
        width=image.width,
        height=image.height,
    )
