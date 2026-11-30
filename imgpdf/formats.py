"""Format registry, plugin initialization, and media type detection."""

from __future__ import annotations

import gzip
from pathlib import Path
from typing import Any
import zlib

from PIL import features

from imgpdf.utils import (
    CorruptDocumentError,
    FormatNotSupportedError,
    IMAGE_EXTENSIONS,
    PDF_EXTENSIONS,
)

_HEIF_REGISTERED: bool = False
_HEIF_AVAILABLE: bool = False


def ensure_image_plugins() -> bool:
    """Register optional Pillow openers (such as pillow-heif for HEIC/HEIF/AVIF)."""
    global _HEIF_REGISTERED, _HEIF_AVAILABLE
    if _HEIF_REGISTERED:
        return _HEIF_AVAILABLE
    _HEIF_REGISTERED = True
    try:
        import pillow_heif  # type: ignore[import-not-found]

        pillow_heif.register_heif_opener()
        _HEIF_AVAILABLE = True
    except Exception:
        _HEIF_AVAILABLE = False
    return _HEIF_AVAILABLE


ensure_image_plugins()

VECTOR_INPUT_EXTENSIONS: tuple[str, ...] = (".svg", ".svgz")
RASTER_INPUT_EXTENSIONS: tuple[str, ...] = tuple(
    ext for ext in IMAGE_EXTENSIONS if ext not in VECTOR_INPUT_EXTENSIONS
)
IMAGE_INPUT_EXTENSIONS: tuple[str, ...] = IMAGE_EXTENSIONS

OUTPUT_IMAGE_FORMATS: dict[str, tuple[str, str]] = {
    "png": ("PNG", ".png"),
    "jpg": ("JPEG", ".jpg"),
    "jpeg": ("JPEG", ".jpg"),
    "webp": ("WEBP", ".webp"),
    "bmp": ("BMP", ".bmp"),
    "tiff": ("TIFF", ".tiff"),
    "tif": ("TIFF", ".tif"),
    "gif": ("GIF", ".gif"),
    "ico": ("ICO", ".ico"),
    "ppm": ("PPM", ".ppm"),
    "avif": ("AVIF", ".avif"),
    "heic": ("HEIF", ".heic"),
    "heif": ("HEIF", ".heif"),
}


def get_supported_capabilities() -> dict[str, Any]:
    """Return runtime format capabilities supported by installed wheel libraries."""
    heif_ok = ensure_image_plugins()
    avif_ok = bool(features.check("avif")) or heif_ok
    webp_ok = bool(features.check("webp"))
    return {
        "jpeg": True,
        "png": True,
        "webp": webp_ok,
        "gif": True,
        "bmp": True,
        "tiff": True,
        "ico": True,
        "netpbm": True,
        "svg": True,
        "heic": heif_ok,
        "avif": avif_ok,
        "pdf": True,
    }


def resolve_output_image_format(fmt: str) -> tuple[str, str]:
    """Resolve a target image format string into ``(pillow_format, extension)``."""
    ensure_image_plugins()
    key = fmt.strip().lower().lstrip(".")
    if key not in OUTPUT_IMAGE_FORMATS:
        supported = ", ".join(sorted(OUTPUT_IMAGE_FORMATS))
        raise FormatNotSupportedError(
            f"Unsupported output image format {fmt!r}. Supported formats: {supported}"
        )
    pil_fmt, ext = OUTPUT_IMAGE_FORMATS[key]
    caps = get_supported_capabilities()
    if key in ("heic", "heif") and not caps["heic"]:
        raise FormatNotSupportedError("HEIC/HEIF support requires pillow-heif to be installed.")
    if key == "avif" and not caps["avif"]:
        raise FormatNotSupportedError("AVIF support is not available in this Pillow build.")
    return (pil_fmt, ext)


def is_svg_file(path: Path) -> bool:
    """Detect whether ``path`` is an SVG or compressed SVGZ vector graphic."""
    return path.suffix.lower() in (".svg", ".svgz")


def read_svg_bytes(path: Path) -> bytes:
    """Read and validate raw XML bytes from an ``.svg`` or gzip-compressed ``.svgz`` file."""
    try:
        raw = path.read_bytes()
        if path.suffix.lower() == ".svgz" or raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
    except (OSError, gzip.BadGzipFile, EOFError, zlib.error) as exc:
        raise CorruptDocumentError(f"Failed to read SVG file '{path}': {exc}") from exc

    snippet = raw[:4096].lstrip()
    if not snippet or (b"<svg" not in raw.lower()):
        raise CorruptDocumentError(f"File '{path}' is not a valid SVG XML document.")
    return raw


def is_pdf_file(path: Path) -> bool:
    """Detect whether ``path`` is a PDF document by extension or %PDF- magic header."""
    if path.suffix.lower() == ".pdf":
        return True
    try:
        with path.open("rb") as fh:
            header = fh.read(8)
        return header.startswith(b"%PDF-")
    except OSError:
        return False
