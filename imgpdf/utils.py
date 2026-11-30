"""Shared utilities, bounds validators, parsers, and CliError hierarchy for imgpdf."""

from __future__ import annotations

import glob as glob_module
import math
import os
from pathlib import Path
import re
from typing import Iterable, Literal, Sequence

from PIL import ImageColor

MM_TO_PT: float = 72.0 / 25.4
CM_TO_PT: float = 72.0 / 2.54
INCH_TO_PT: float = 72.0
MIN_PDF_PAGE_PT: float = 3.0
MAX_PDF_PAGE_PT: float = 14400.0

MIN_DPI: float = 1.0
MAX_DPI: float = 2400.0
MIN_QUALITY: int = 1
MAX_QUALITY: int = 100

IMAGE_EXTENSIONS: tuple[str, ...] = (
    ".jpg",
    ".jpeg",
    ".jpe",
    ".jfif",
    ".png",
    ".webp",
    ".gif",
    ".bmp",
    ".dib",
    ".tif",
    ".tiff",
    ".ico",
    ".ppm",
    ".pgm",
    ".pbm",
    ".pnm",
    ".svg",
    ".svgz",
    ".heic",
    ".heif",
    ".avif",
)

PDF_EXTENSIONS: tuple[str, ...] = (".pdf",)

PAPER_SIZES_PT: dict[str, tuple[float, float]] = {
    "a4": (210.0 * MM_TO_PT, 297.0 * MM_TO_PT),
    "letter": (8.5 * INCH_TO_PT, 11.0 * INCH_TO_PT),
    "legal": (8.5 * INCH_TO_PT, 14.0 * INCH_TO_PT),
}

PageSize = Literal["fit", "a4", "letter", "legal"]
PageOrientation = Literal["auto", "portrait", "landscape"]
FitMode = Literal["contain", "cover", "stretch"]
SortMode = Literal["none", "name", "natural", "mtime"]


class CliError(Exception):
    """User-facing CLI and library error designed to exit cleanly without a traceback."""


ImgPdfError = CliError


class NoInputsFoundError(CliError):
    """Raised when no matching input files are found."""


class FormatNotSupportedError(CliError):
    """Raised when an input or output file format is unsupported."""


class InvalidPageSpecError(CliError):
    """Raised when a page range specification is malformed or out of bounds."""


class CorruptDocumentError(CliError):
    """Raised when an image or PDF file is corrupt, unreadable, or password-protected."""


def validate_dpi(dpi: float | int | None) -> float | None:
    """Validate that ``dpi`` (when provided) satisfies ``1 <= dpi <= 2400``."""
    if dpi is None:
        return None
    if isinstance(dpi, bool) or not isinstance(dpi, (int, float)):
        raise CliError(f"Invalid DPI {dpi!r}: expected a number between 1 and 2400.")
    val = float(dpi)
    if math.isnan(val) or math.isinf(val) or not (MIN_DPI <= val <= MAX_DPI):
        raise CliError(f"Invalid DPI {dpi}: must be between {int(MIN_DPI)} and {int(MAX_DPI)}.")
    return val


def validate_quality(quality: int | None) -> int | None:
    """Validate that ``quality`` (when provided) satisfies ``1 <= quality <= 100``."""
    if quality is None:
        return None
    if isinstance(quality, bool) or not isinstance(quality, int):
        raise CliError(f"Invalid quality {quality!r}: expected an integer between 1 and 100.")
    if not (MIN_QUALITY <= quality <= MAX_QUALITY):
        raise CliError(f"Invalid quality {quality}: must be between {MIN_QUALITY} and {MAX_QUALITY}.")
    return quality


def validate_path_str(raw: str | os.PathLike[str], label: str = "path") -> Path:
    """Validate a user-supplied filesystem path string and reject empty or NUL-byte paths."""
    if raw is None or isinstance(raw, bool):
        raise CliError(f"Invalid {label} {raw!r}: expected a filesystem path.")
    try:
        text = os.fspath(raw)
    except TypeError as exc:
        raise CliError(f"Invalid {label} {raw!r}: expected a filesystem path.") from exc
    if not isinstance(text, str):
        raise CliError(f"Invalid {label}: expected a UTF-8 string path.")
    if "\x00" in text:
        raise CliError(f"Invalid {label}: path contains an embedded NUL byte.")
    if not text or not text.strip():
        raise CliError(f"Invalid {label}: path cannot be empty.")
    return Path(text)


def resolve_pdf_output_path(output: str | os.PathLike[str]) -> Path:
    """Validate and normalize an output PDF path, rejecting directories and empty names."""
    raw_str = os.fspath(output) if not isinstance(output, (bool, type(None))) else ""
    out_path = validate_path_str(output, "output PDF path")
    if raw_str.strip() in (".", "..", "/") or not out_path.name or out_path.name in (".", ".."):
        raise CliError(f"Invalid output PDF file path: {output!r}")
    try:
        if out_path.exists() and out_path.is_dir():
            raise CliError(f"Output PDF path is an existing directory: '{out_path}'")
        if out_path.suffix.lower() != ".pdf":
            out_path = out_path.with_name(f"{out_path.name}.pdf")
        if out_path.exists() and out_path.is_dir():
            raise CliError(f"Output PDF path is an existing directory: '{out_path}'")
    except (OSError, ValueError) as exc:
        raise CliError(f"Invalid output PDF path '{output}': {exc}") from exc
    return out_path


def ensure_output_directory(output_dir: str | os.PathLike[str]) -> Path:
    """Validate and create ``output_dir``, rejecting paths that point to existing regular files."""
    out_dir = validate_path_str(output_dir, "output directory")
    try:
        if out_dir.exists() and not out_dir.is_dir():
            raise CliError(
                f"Output directory path points to an existing non-directory file: '{out_dir}'"
            )
        out_dir.mkdir(parents=True, exist_ok=True)
    except CliError:
        raise
    except (OSError, ValueError) as exc:
        raise CliError(f"Cannot create output directory '{out_dir}': {exc}") from exc
    return out_dir


def parse_color(color: str | tuple[int, int, int]) -> tuple[int, int, int]:
    """Convert a CSS/hex color string or RGB tuple into an (R, G, B) 0..255 tuple."""
    if isinstance(color, tuple):
        if (
            len(color) != 3
            or any(isinstance(c, bool) or not isinstance(c, int) or not (0 <= c <= 255) for c in color)
        ):
            raise CliError(f"RGB color tuple must have 3 ints in 0..255, got {color!r}")
        return color
    if not isinstance(color, str):
        raise CliError(f"Invalid color {color!r}: expected a hex or CSS color string.")
    text = color.strip()
    if not text:
        raise CliError("Background color string cannot be empty.")
    try:
        rgb = ImageColor.getrgb(text)
    except ValueError as exc:
        raise CliError(f"Invalid color {color!r}: {exc}") from exc
    return (rgb[0], rgb[1], rgb[2])


_MARGIN_RE = re.compile(
    r"^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(pt|mm|cm|in|px)?\s*$",
    re.IGNORECASE,
)


def parse_margin(value: float | int | str) -> float:
    """Parse a margin specification into non-negative PDF points (1 pt = 1/72 inch)."""
    if isinstance(value, bool):
        raise CliError(f"Invalid margin {value!r}: expected a non-negative number or length.")
    if isinstance(value, (int, float)):
        pts = float(value)
    elif isinstance(value, str):
        match = _MARGIN_RE.match(value)
        if not match:
            raise CliError(
                f"Invalid margin {value!r}; expected a non-negative number with optional unit (pt, mm, cm, in)."
            )
        amount = float(match.group(1))
        unit = (match.group(2) or "pt").lower()
        if unit in ("pt", "px"):
            pts = amount
        elif unit == "mm":
            pts = amount * MM_TO_PT
        elif unit == "cm":
            pts = amount * CM_TO_PT
        elif unit == "in":
            pts = amount * INCH_TO_PT
        else:
            raise CliError(f"Unsupported margin unit: {unit!r}")
    else:
        raise CliError(f"Unsupported margin value {value!r}")

    if math.isnan(pts) or math.isinf(pts) or pts < 0:
        raise CliError(f"Invalid margin {value!r}: margin must be non-negative (>= 0).")
    return pts


def natural_sort_key(path: Path) -> list[int | str]:
    """Human-friendly natural sort key so page2 comes before page10."""
    parts = re.split(r"(\d+)", str(path))
    return [int(part) if part.isdigit() else part.lower() for part in parts]


def sort_paths(paths: Sequence[Path], sort: SortMode = "none", reverse: bool = False) -> list[Path]:
    """Order file paths according to the requested sort strategy."""
    if sort == "none":
        ordered = list(paths)
    elif sort == "name":
        ordered = sorted(paths, key=lambda p: str(p))
    elif sort == "natural":
        ordered = sorted(paths, key=natural_sort_key)
    elif sort == "mtime":
        ordered = sorted(paths, key=lambda p: (p.stat().st_mtime_ns, str(p)))
    else:
        raise CliError(f"Unsupported sort mode {sort!r}; expected none, name, natural, or mtime.")

    if reverse:
        ordered.reverse()
    return ordered


def _has_glob_magic(pattern: str) -> bool:
    return any(ch in pattern for ch in ("*", "?", "["))


def expand_inputs(
    inputs: Sequence[str | os.PathLike[str]],
    *,
    allowed_extensions: Iterable[str] | None = None,
    recursive: bool = True,
    sort: SortMode = "none",
    reverse: bool = False,
) -> list[Path]:
    """Expand files, directories, and glob patterns into an ordered list of Paths."""
    ext_set = (
        {ext.lower() if ext.startswith(".") else f".{ext.lower()}" for ext in allowed_extensions}
        if allowed_extensions is not None
        else None
    )

    collected: list[Path] = []
    for raw in inputs:
        candidate = validate_path_str(raw, "input path")
        raw_str = str(candidate)

        try:
            exists = candidate.exists()
        except OSError as exc:
            raise CliError(f"Cannot access input path '{raw_str}': {exc}") from exc

        if exists:
            if candidate.is_file():
                collected.append(candidate)
            elif candidate.is_dir():
                dir_files: list[Path] = []
                try:
                    if recursive:
                        for dirpath, dirnames, filenames in os.walk(candidate):
                            dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
                            for fname in sorted(filenames):
                                if fname.startswith("."):
                                    continue
                                fpath = Path(dirpath) / fname
                                if ext_set is None or fpath.suffix.lower() in ext_set:
                                    dir_files.append(fpath)
                    else:
                        for entry in sorted(candidate.iterdir(), key=lambda p: p.name):
                            if entry.is_file() and not entry.name.startswith("."):
                                if ext_set is None or entry.suffix.lower() in ext_set:
                                    dir_files.append(entry)
                except OSError as exc:
                    raise CliError(f"Cannot read directory '{candidate}': {exc}") from exc

                if sort == "none":
                    dir_files = sorted(dir_files, key=natural_sort_key)
                collected.extend(dir_files)
            else:
                raise CliError(f"Unsupported path object: {candidate}")
        elif _has_glob_magic(raw_str):
            try:
                matches = sorted(
                    glob_module.glob(raw_str, recursive=True),
                    key=lambda s: natural_sort_key(Path(s)),
                )
            except OSError as exc:
                raise CliError(f"Invalid glob pattern '{raw_str}': {exc}") from exc
            matched_files = [
                Path(m)
                for m in matches
                if Path(m).is_file() and (ext_set is None or Path(m).suffix.lower() in ext_set)
            ]
            if not matched_files:
                raise NoInputsFoundError(f"Glob pattern matched no supported files: {raw_str}")
            collected.extend(matched_files)
        else:
            raise CliError(f"Input file or directory not found: {raw_str}")

    return sort_paths(collected, sort=sort, reverse=reverse)


_PAGE_RANGE_RE = re.compile(r"^(\d+)-(\d+)$")


def parse_page_groups(spec: str | None, total_pages: int) -> list[tuple[str, list[int]]]:
    """Parse a 1-based page range specification into ``(label, zero_based_indices)`` groups."""
    if isinstance(total_pages, bool) or not isinstance(total_pages, int) or total_pages <= 0:
        raise InvalidPageSpecError("Document contains 0 pages.")

    if spec is None:
        return [("all", list(range(total_pages)))]

    if not isinstance(spec, str):
        raise InvalidPageSpecError(f"Invalid page specification: {spec!r}")

    stripped = spec.strip()
    if not stripped:
        raise InvalidPageSpecError(f"Page specification cannot be empty: {spec!r}")
    if stripped.lower() == "all":
        return [("all", list(range(total_pages)))]

    groups: list[tuple[str, list[int]]] = []
    tokens = [tok.strip() for tok in spec.split(",")]
    if any(not tok for tok in tokens):
        raise InvalidPageSpecError(f"Malformed page specification: {spec!r}")

    for tok in tokens:
        if tok.isdigit() and tok.isascii():
            page_num = int(tok)
            if page_num < 1 or page_num > total_pages:
                raise InvalidPageSpecError(
                    f"Page {page_num} is out of range (document has {total_pages} page(s))."
                )
            groups.append((tok, [page_num - 1]))
            continue

        match = _PAGE_RANGE_RE.match(tok)
        if not match or not tok.isascii():
            raise InvalidPageSpecError(f"Invalid page range token {tok!r} in {spec!r}")

        start_num = int(match.group(1))
        end_num = int(match.group(2))

        if start_num < 1 or end_num < 1 or start_num > total_pages or end_num > total_pages:
            raise InvalidPageSpecError(
                f"Page range {tok!r} is out of bounds (document has {total_pages} page(s))."
            )

        if start_num <= end_num:
            indices = list(range(start_num - 1, end_num))
        else:
            indices = list(range(start_num - 1, end_num - 2, -1))
        groups.append((tok, indices))

    return groups


def parse_page_spec(spec: str | None, total_pages: int) -> list[int]:
    """Flatten ``parse_page_groups`` into a list of 0-based page indices in specified order."""
    indices: list[int] = []
    for _, group_indices in parse_page_groups(spec, total_pages):
        indices.extend(group_indices)
    return indices


_SLICE_SUFFIX_RE = re.compile(r"^(?P<path>.+):(?P<pages>(?:all|[0-9,\-\s]+))$", re.IGNORECASE)


def split_path_and_page_spec(raw: str | os.PathLike[str]) -> tuple[Path, str | None]:
    """Split an input token like ``report.pdf:1-3,5`` into ``(Path('report.pdf'), '1-3,5')``."""
    direct = validate_path_str(raw, "input path")
    text = str(direct)
    try:
        if direct.exists():
            return (direct, None)

        if ":" in text:
            lhs_raw, rhs_raw = text.rsplit(":", 1)
            if len(lhs_raw) > 1 and Path(lhs_raw).exists():
                return (Path(lhs_raw), rhs_raw.strip() or "-")
    except OSError as exc:
        raise CliError(f"Cannot access input path '{text}': {exc}") from exc

    match = _SLICE_SUFFIX_RE.match(text)
    if match:
        lhs = match.group("path")
        rhs = match.group("pages").strip()
        if len(lhs) > 1 and rhs:
            return (Path(lhs), rhs)

    return (direct, None)
