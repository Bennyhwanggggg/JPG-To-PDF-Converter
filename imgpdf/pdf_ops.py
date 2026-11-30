"""PDF document operations: merge (mixed PDFs + images + SVGs), split, rotate, and info."""

from __future__ import annotations

from dataclasses import dataclass
import io
import logging
import math
import os
from pathlib import Path
import struct
from typing import Any, Sequence
import warnings
import zlib

from PIL import Image, UnidentifiedImageError
import pymupdf as fitz
from pypdf import PdfReader, PdfWriter
from pypdf.errors import FileNotDecryptedError, PdfReadError, PdfStreamError, PyPdfError

from imgpdf.formats import (
    ensure_image_plugins,
    is_pdf_file,
    is_svg_file,
    read_svg_bytes,
)
from imgpdf.image_to_pdf import AllFramesPolicy, append_image_to_doc
from imgpdf.utils import (
    CliError,
    CorruptDocumentError,
    FitMode,
    IMAGE_EXTENSIONS,
    MM_TO_PT,
    NoInputsFoundError,
    PDF_EXTENSIONS,
    PageOrientation,
    PageSize,
    ensure_output_directory,
    expand_inputs,
    parse_color,
    parse_margin,
    parse_page_groups,
    parse_page_spec,
    resolve_pdf_output_path,
    split_path_and_page_spec,
    validate_dpi,
    validate_path_str,
    validate_quality,
)

fitz.TOOLS.mupdf_display_errors(False)
logging.getLogger("pypdf").setLevel(logging.ERROR)

MERGE_EXTENSIONS: tuple[str, ...] = PDF_EXTENSIONS + IMAGE_EXTENSIONS


@dataclass(frozen=True)
class MergeResult:
    """Summary of merging multiple PDFs and/or images into one PDF."""

    output_path: Path
    page_count: int
    input_count: int


@dataclass(frozen=True)
class SplitResult:
    """Summary of splitting or extracting pages from a PDF."""

    input_path: Path
    output_paths: tuple[Path, ...]
    page_counts: tuple[int, ...]


@dataclass(frozen=True)
class RotateResult:
    """Summary of rotating pages in a PDF."""

    input_path: Path
    output_path: Path
    total_pages: int
    rotated_pages: tuple[int, ...]
    degrees: int


def merge_documents(
    inputs: Sequence[str | os.PathLike[str]],
    output: str | os.PathLike[str],
    *,
    pages: str | None = None,
    auto_orient: bool = True,
    bg_color: str | tuple[int, int, int] = "#FFFFFF",
    page_size: PageSize = "fit",
    orientation: PageOrientation = "auto",
    margin: float | int | str = 0.0,
    fit: FitMode = "contain",
    rotate: int = 0,
    dpi: float | None = None,
    quality: int | None = None,
    all_frames: AllFramesPolicy = "auto",
    title: str | None = None,
    author: str | None = None,
) -> MergeResult:
    """Merge PDFs (with optional ``file.pdf:1-3`` slices) and images in exact specified order."""
    ensure_image_plugins()
    validate_dpi(dpi)
    validate_quality(quality)
    parse_margin(margin)
    parse_color(bg_color)
    if isinstance(rotate, bool) or not isinstance(rotate, int) or rotate % 360 not in (0, 90, 180, 270):
        raise CliError(f"rotate must be one of 0, 90, 180, 270; got {rotate!r}")

    if not inputs:
        raise NoInputsFoundError("No input files provided to merge.")

    out_path = resolve_pdf_output_path(output)
    out_resolved = out_path.resolve()
    out_existed_before = out_path.exists()

    resolved_items: list[tuple[Path, str | None]] = []
    for raw in inputs:
        base_path, inline_slice = split_path_and_page_spec(raw)
        if base_path.exists():
            if base_path.is_file():
                # Always preserve explicit file arguments so in-place merge
                # e.g. `merge a.pdf b.pdf -o a.pdf` never silently drops `a.pdf`.
                resolved_items.append((base_path, inline_slice))
            elif base_path.is_dir():
                if inline_slice is not None:
                    raise CliError(
                        f"Page slice syntax cannot be applied to a directory: {raw!r}"
                    )
                expanded = expand_inputs(
                    [base_path],
                    allowed_extensions=MERGE_EXTENSIONS,
                    recursive=True,
                    sort="natural",
                )
                for p in expanded:
                    if not (out_existed_before and p.resolve() == out_resolved):
                        resolved_items.append((p, None))
            else:
                raise CliError(f"Unsupported input path: {base_path}")
        else:
            expanded = expand_inputs(
                [os.fspath(base_path)],
                allowed_extensions=MERGE_EXTENSIONS,
                recursive=True,
                sort="natural",
            )
            for p in expanded:
                resolved_items.append((p, inline_slice))

    if not resolved_items:
        raise NoInputsFoundError("No mergeable PDF or image files found.")

    try:
        with fitz.open() as out_doc:
            for item_path, inline_slice in resolved_items:
                if is_pdf_file(item_path):
                    try:
                        with fitz.open(str(item_path)) as src_pdf:
                            if src_pdf.needs_pass or src_pdf.is_encrypted:
                                raise CorruptDocumentError(
                                    f"PDF '{item_path}' is password-protected / encrypted and cannot be merged."
                                )
                            if not src_pdf.is_pdf:
                                raise CorruptDocumentError(
                                    f"File '{item_path}' is not a valid PDF."
                                )
                            if len(src_pdf) == 0:
                                raise CorruptDocumentError(
                                    f"PDF '{item_path}' contains 0 pages."
                                )
                            effective_spec = inline_slice if inline_slice is not None else pages
                            indices = parse_page_spec(effective_spec, len(src_pdf))
                            for idx in indices:
                                out_doc.insert_pdf(src_pdf, from_page=idx, to_page=idx)
                                if rotate % 360 != 0:
                                    inserted_page = out_doc[-1]
                                    inserted_page.set_rotation(
                                        (inserted_page.rotation + rotate) % 360
                                    )
                    except CliError:
                        raise
                    except Exception as exc:
                        raise CorruptDocumentError(
                            f"Failed to open or merge PDF '{item_path}': {exc}"
                        ) from exc
                else:
                    if inline_slice is not None:
                        with fitz.open() as temp_doc:
                            append_image_to_doc(
                                temp_doc,
                                item_path,
                                auto_orient=auto_orient,
                                bg_color=bg_color,
                                page_size=page_size,
                                orientation=orientation,
                                margin=margin,
                                fit=fit,
                                rotate=rotate,
                                dpi=dpi,
                                quality=quality,
                                all_frames=True,
                            )
                            indices = parse_page_spec(inline_slice, len(temp_doc))
                            for idx in indices:
                                out_doc.insert_pdf(temp_doc, from_page=idx, to_page=idx)
                    else:
                        append_image_to_doc(
                            out_doc,
                            item_path,
                            auto_orient=auto_orient,
                            bg_color=bg_color,
                            page_size=page_size,
                            orientation=orientation,
                            margin=margin,
                            fit=fit,
                            rotate=rotate,
                            dpi=dpi,
                            quality=quality,
                            all_frames=all_frames,
                        )

            meta: dict[str, str] = {"creator": "imgpdf", "producer": "imgpdf (PyMuPDF)"}
            if title is not None:
                meta["title"] = str(title)
            if author is not None:
                meta["author"] = str(author)
            out_doc.set_metadata(meta)

            pdf_bytes = out_doc.tobytes(garbage=3, deflate=True)
            total_pages = len(out_doc)
    except CliError:
        raise
    except Exception as exc:
        raise CliError(f"Failed to assemble merged PDF '{out_path}': {exc}") from exc

    try:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(pdf_bytes)
    except OSError as exc:
        raise CliError(f"Failed to write output PDF '{out_path}': {exc}") from exc

    return MergeResult(
        output_path=out_path,
        page_count=total_pages,
        input_count=len(resolved_items),
    )


_PYPDF_CORRUPT_EXCEPTIONS = (
    FileNotDecryptedError,
    PdfReadError,
    PdfStreamError,
    PyPdfError,
    OSError,
    ValueError,
    KeyError,
    IndexError,
    TypeError,
    AttributeError,
    AssertionError,
    ZeroDivisionError,
    RecursionError,
    OverflowError,
    zlib.error,
    struct.error,
)


def _open_pypdf_reader(pdf_path: Path) -> PdfReader:
    if not pdf_path.exists():
        raise CliError(f"Input PDF not found: {pdf_path}")
    if not pdf_path.is_file():
        raise CorruptDocumentError(f"Input PDF path is not a regular file: {pdf_path}")
    try:
        data = pdf_path.read_bytes()
        if not data:
            raise CorruptDocumentError(f"PDF '{pdf_path}' is empty.")
        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            raise CorruptDocumentError(
                f"PDF '{pdf_path}' is password-protected / encrypted and cannot be processed."
            )
        if len(reader.pages) == 0:
            raise CorruptDocumentError(f"PDF '{pdf_path}' contains 0 pages.")
        return reader
    except CliError:
        raise
    except _PYPDF_CORRUPT_EXCEPTIONS as exc:
        raise CorruptDocumentError(f"Failed to read PDF '{pdf_path}': {exc}") from exc


def _write_pdf_subset(reader: PdfReader, indices: Sequence[int], dest: Path) -> int:
    try:
        writer = PdfWriter()
        for idx in indices:
            writer.add_page(reader.pages[idx])
        try:
            raw_meta = reader.metadata
        except _PYPDF_CORRUPT_EXCEPTIONS:
            raw_meta = None
        if isinstance(raw_meta, dict):
            clean_meta = {
                k: str(v)
                for k, v in raw_meta.items()
                if isinstance(k, str) and k.startswith("/") and v is not None
            }
            if clean_meta:
                writer.add_metadata(clean_meta)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("wb") as fh:
            writer.write(fh)
        return len(indices)
    except _PYPDF_CORRUPT_EXCEPTIONS as exc:
        raise CorruptDocumentError(f"Failed writing split PDF '{dest}': {exc}") from exc


def split_pdf(
    pdf_path: str | os.PathLike[str],
    *,
    output: str | os.PathLike[str] | None = None,
    output_dir: str | os.PathLike[str] | None = None,
    every: int | None = None,
    pages: str | None = None,
    per_range: bool = False,
    burst: bool = False,
    prefix: str | None = None,
) -> SplitResult:
    """Split or extract pages from ``pdf_path``."""
    if every is not None and (isinstance(every, bool) or not isinstance(every, int) or every <= 0):
        raise CliError(f"--every must be a positive integer, got {every!r}")
    if every is not None and pages is not None:
        raise CliError("Cannot combine --every and --pages in the same split command.")

    src = validate_path_str(pdf_path, "input PDF")
    reader = _open_pypdf_reader(src)
    total_pages = len(reader.pages)
    if total_pages == 0:
        raise CorruptDocumentError(f"PDF '{src}' contains 0 pages.")

    raw_prefix = prefix if prefix is not None else src.stem
    if "\x00" in raw_prefix:
        raise CliError("Invalid --prefix: contains embedded NUL byte.")
    file_prefix = Path(raw_prefix).name or src.stem or "split"
    pad_width = max(3, len(str(total_pages)))

    target_single_pdf: Path | None = None
    out_dir: Path
    if output_dir is not None:
        out_dir = validate_path_str(output_dir, "output directory")
    elif output is not None:
        cand = validate_path_str(output, "output path")
        if cand.suffix.lower() == ".pdf" and not cand.is_dir():
            target_single_pdf = resolve_pdf_output_path(output)
            out_dir = target_single_pdf.parent
        else:
            out_dir = cand
    else:
        out_dir = Path(".")

    written: list[Path] = []
    counts: list[int] = []

    if every is not None:
        if target_single_pdf is not None:
            raise CliError(
                "--every produces multiple files; pass an output directory instead of a single .pdf file."
            )
        out_dir = ensure_output_directory(out_dir)
        for start in range(0, total_pages, every):
            chunk = list(range(start, min(total_pages, start + every)))
            first_p, last_p = chunk[0] + 1, chunk[-1] + 1
            if first_p == last_p:
                name = f"{file_prefix}_page_{first_p:0{pad_width}d}.pdf"
            else:
                name = f"{file_prefix}_pages_{first_p:0{pad_width}d}-{last_p:0{pad_width}d}.pdf"
            dest = out_dir / name
            counts.append(_write_pdf_subset(reader, chunk, dest))
            written.append(dest)
        return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))

    if pages is not None and pages.strip().lower() != "all":
        groups = parse_page_groups(pages, total_pages)
        flat_indices = [idx for _, grp in groups for idx in grp]

        if target_single_pdf is not None and not per_range and not burst:
            counts.append(_write_pdf_subset(reader, flat_indices, target_single_pdf))
            written.append(target_single_pdf)
            return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))

        out_dir = ensure_output_directory(out_dir)
        if burst:
            seen_burst: dict[str, int] = {}
            for idx in flat_indices:
                pnum = idx + 1
                stem = f"{file_prefix}_page_{pnum:0{pad_width}d}"
                occ = seen_burst.get(stem, 0)
                seen_burst[stem] = occ + 1
                dest = out_dir / (f"{stem}.pdf" if occ == 0 else f"{stem}_{occ + 1}.pdf")
                counts.append(_write_pdf_subset(reader, [idx], dest))
                written.append(dest)
            return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))

        seen_labels: dict[str, int] = {}
        for label, grp_indices in groups:
            safe_label = label.replace(" ", "")
            stem = f"{file_prefix}_pages_{safe_label}"
            occ = seen_labels.get(stem, 0)
            seen_labels[stem] = occ + 1
            dest = out_dir / (f"{stem}.pdf" if occ == 0 else f"{stem}_{occ + 1}.pdf")
            counts.append(_write_pdf_subset(reader, grp_indices, dest))
            written.append(dest)
        return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))

    if target_single_pdf is not None and not burst:
        if pages is not None and pages.strip().lower() == "all":
            all_idx = list(range(total_pages))
            counts.append(_write_pdf_subset(reader, all_idx, target_single_pdf))
            written.append(target_single_pdf)
            return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))
        raise CliError(
            "Burst split produces multiple PDFs; specify an output directory rather than a single .pdf file."
        )

    out_dir = ensure_output_directory(out_dir)
    for idx in range(total_pages):
        dest = out_dir / f"{file_prefix}_page_{idx + 1:0{pad_width}d}.pdf"
        counts.append(_write_pdf_subset(reader, [idx], dest))
        written.append(dest)

    return SplitResult(input_path=src, output_paths=tuple(written), page_counts=tuple(counts))


def rotate_pdf(
    pdf_path: str | os.PathLike[str],
    output: str | os.PathLike[str],
    degrees: int,
    *,
    pages: str | None = "all",
) -> RotateResult:
    """Rotate selected pages of ``pdf_path`` clockwise by non-zero multiple of 90 degrees."""
    if isinstance(degrees, bool) or not isinstance(degrees, int):
        raise CliError(f"Rotation angle must be an integer multiple of 90 degrees, got {degrees!r}")
    if degrees % 90 != 0 or degrees % 360 == 0:
        raise CliError(
            f"Rotation angle must be a non-zero multiple of 90 degrees (e.g. 90, 180, 270, -90), got {degrees}"
        )
    normalized_deg = degrees % 360

    src = validate_path_str(pdf_path, "input PDF")
    out_path = resolve_pdf_output_path(output)
    reader = _open_pypdf_reader(src)
    total_pages = len(reader.pages)
    selected = parse_page_spec(pages, total_pages)
    selected_set = set(selected)

    try:
        writer = PdfWriter()
        for idx, page in enumerate(reader.pages):
            if idx in selected_set and normalized_deg != 0:
                page.rotate(normalized_deg)
            writer.add_page(page)

        try:
            raw_meta = reader.metadata
        except _PYPDF_CORRUPT_EXCEPTIONS:
            raw_meta = None
        if isinstance(raw_meta, dict):
            clean_meta = {
                k: str(v)
                for k, v in raw_meta.items()
                if isinstance(k, str) and k.startswith("/") and v is not None
            }
            if clean_meta:
                writer.add_metadata(clean_meta)

        buf = io.BytesIO()
        writer.write(buf)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(buf.getvalue())
    except _PYPDF_CORRUPT_EXCEPTIONS as exc:
        raise CorruptDocumentError(f"Failed rotating PDF '{src}': {exc}") from exc

    return RotateResult(
        input_path=src,
        output_path=out_path,
        total_pages=total_pages,
        rotated_pages=tuple(sorted(i + 1 for i in selected_set)),
        degrees=normalized_deg,
    )


def inspect_file(path: str | os.PathLike[str]) -> dict[str, Any]:
    """Return structured metadata, page/frame count, and dimensions for a PDF or image."""
    ensure_image_plugins()
    target = validate_path_str(path, "file")
    try:
        if not target.exists():
            raise CliError(f"File not found: {target}")
        if not target.is_file():
            raise CliError(f"Path is not a regular file: {target}")
        size_bytes = target.stat().st_size
    except OSError as exc:
        raise CliError(f"Cannot access file '{target}': {exc}") from exc

    if size_bytes == 0:
        raise CorruptDocumentError(f"File '{target}' is empty (0 bytes).")

    if is_pdf_file(target):
        reader = _open_pypdf_reader(target)
        try:
            try:
                raw_meta = reader.metadata or {}
            except _PYPDF_CORRUPT_EXCEPTIONS:
                raw_meta = {}
            metadata = {
                "title": str(raw_meta.title) if getattr(raw_meta, "title", None) else None,
                "author": str(raw_meta.author) if getattr(raw_meta, "author", None) else None,
                "subject": str(raw_meta.subject) if getattr(raw_meta, "subject", None) else None,
                "creator": str(raw_meta.creator) if getattr(raw_meta, "creator", None) else None,
                "producer": str(raw_meta.producer) if getattr(raw_meta, "producer", None) else None,
            }
            pages_info: list[dict[str, Any]] = []
            for idx, page in enumerate(reader.pages):
                mb = page.mediabox
                raw_w = float(mb.width)
                raw_h = float(mb.height)
                if not math.isfinite(raw_w) or not math.isfinite(raw_h) or raw_w <= 0 or raw_h <= 0:
                    raise CorruptDocumentError(
                        f"PDF '{target}' page {idx + 1} has invalid MediaBox ({raw_w}x{raw_h})."
                    )
                rot = int(page.get("/Rotate", 0) or 0) % 360
                eff_w, eff_h = (raw_h, raw_w) if rot in (90, 270) else (raw_w, raw_h)
                pages_info.append(
                    {
                        "page": idx + 1,
                        "width_pt": round(eff_w, 2),
                        "height_pt": round(eff_h, 2),
                        "width_mm": round(eff_w / MM_TO_PT, 2),
                        "height_mm": round(eff_h / MM_TO_PT, 2),
                        "rotation": rot,
                    }
                )
        except CliError:
            raise
        except _PYPDF_CORRUPT_EXCEPTIONS as exc:
            raise CorruptDocumentError(f"Failed inspecting PDF '{target}': {exc}") from exc

        return {
            "path": str(target),
            "type": "pdf",
            "format": "PDF",
            "size_bytes": size_bytes,
            "encrypted": False,
            "page_count": len(reader.pages),
            "metadata": metadata,
            "pages": pages_info,
        }

    if is_svg_file(target):
        svg_bytes = read_svg_bytes(target)
        try:
            with fitz.open(stream=svg_bytes, filetype="svg") as svg_doc:
                if len(svg_doc) == 0:
                    raise CorruptDocumentError(f"SVG '{target}' contains no drawable content.")
                rect = svg_doc[0].rect
                w_pt, h_pt = round(float(rect.width), 2), round(float(rect.height), 2)
        except CliError:
            raise
        except Exception as exc:
            raise CorruptDocumentError(f"Failed to inspect SVG '{target}': {exc}") from exc

        if not math.isfinite(w_pt) or not math.isfinite(h_pt) or w_pt <= 0 or h_pt <= 0:
            raise CorruptDocumentError(f"SVG '{target}' has invalid dimensions ({w_pt}x{h_pt}).")

        return {
            "path": str(target),
            "type": "image",
            "format": "SVG",
            "mode": "RGBA",
            "size_bytes": size_bytes,
            "width": w_pt,
            "height": h_pt,
            "frame_count": 1,
            "dpi": None,
            "exif_orientation": None,
            "has_transparency": True,
        }

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with Image.open(target) as img:
                img.load()
                fmt = img.format or target.suffix.lstrip(".").upper()
                mode = img.mode
                width, height = img.size
                if width <= 0 or height <= 0:
                    raise CorruptDocumentError(
                        f"Image '{target}' has invalid dimensions ({width}x{height})."
                    )
                n_frames = int(getattr(img, "n_frames", 1) or 1)
                raw_dpi = img.info.get("dpi")
                dpi_val: list[float] | None = None
                if isinstance(raw_dpi, (tuple, list)) and len(raw_dpi) >= 2:
                    try:
                        dx, dy = float(raw_dpi[0]), float(raw_dpi[1])
                        if math.isfinite(dx) and math.isfinite(dy) and dx > 0 and dy > 0:
                            dpi_val = [round(dx, 2), round(dy, 2)]
                    except (TypeError, ValueError, ZeroDivisionError, OverflowError):
                        dpi_val = None

                exif_orient: int | None = None
                try:
                    raw_orient = img.getexif().get(0x0112)
                    if isinstance(raw_orient, int) and not isinstance(raw_orient, bool):
                        exif_orient = raw_orient
                except Exception:
                    exif_orient = None

                has_alpha = (
                    mode in ("RGBA", "LA", "PA")
                    or "A" in img.getbands()
                    or (mode == "P" and "transparency" in img.info)
                )
    except CliError:
        raise
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        OSError,
        SyntaxError,
        ValueError,
        EOFError,
        ZeroDivisionError,
        struct.error,
        zlib.error,
        IndexError,
        TypeError,
    ) as exc:
        raise CorruptDocumentError(f"Cannot inspect file '{target}': {exc}") from exc

    return {
        "path": str(target),
        "type": "image",
        "format": fmt,
        "mode": mode,
        "size_bytes": size_bytes,
        "width": width,
        "height": height,
        "frame_count": n_frames,
        "dpi": dpi_val,
        "exif_orientation": exif_orient,
        "has_transparency": has_alpha,
    }


def format_inspection_text(info: dict[str, Any]) -> str:
    """Render an ``inspect_file`` dictionary as readable plain text."""
    lines = [
        f"Path: {info['path']}",
        f"Type: {info['type'].upper()} ({info['format']})",
        f"Size: {info['size_bytes']} bytes",
    ]
    if info["type"] == "pdf":
        lines.append(f"Pages: {info['page_count']}")
        lines.append(f"Encrypted: {info['encrypted']}")
        meta = info.get("metadata") or {}
        for key in ("title", "author", "subject", "creator", "producer"):
            if meta.get(key):
                lines.append(f"{key.capitalize()}: {meta[key]}")
        for p in info.get("pages", []):
            lines.append(
                f"  Page {p['page']}: {p['width_pt']} x {p['height_pt']} pt "
                f"({p['width_mm']} x {p['height_mm']} mm), rotate={p['rotation']}°"
            )
    else:
        lines.append(f"Dimensions: {info['width']} x {info['height']}")
        lines.append(f"Mode: {info['mode']}")
        lines.append(f"Frames: {info['frame_count']}")
        if info.get("dpi"):
            lines.append(f"DPI: {info['dpi'][0]} x {info['dpi'][1]}")
        if info.get("exif_orientation") is not None:
            lines.append(f"EXIF Orientation: {info['exif_orientation']}")
        lines.append(f"Transparency: {info['has_transparency']}")
    return "\n".join(lines)
