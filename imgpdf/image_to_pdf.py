"""Multi-format Image -> PDF conversion engine."""

from __future__ import annotations

from dataclasses import dataclass
import io
import math
import os
from pathlib import Path
import re
import struct
from typing import Literal, Sequence
import warnings
import zlib

from PIL import Image, ImageOps, UnidentifiedImageError
import pymupdf as fitz

from imgpdf.formats import (
    ensure_image_plugins,
    is_svg_file,
    read_svg_bytes,
)
from imgpdf.utils import (
    CliError,
    CorruptDocumentError,
    FitMode,
    IMAGE_EXTENSIONS,
    MAX_PDF_PAGE_PT,
    MIN_PDF_PAGE_PT,
    NoInputsFoundError,
    PAPER_SIZES_PT,
    PageOrientation,
    PageSize,
    SortMode,
    expand_inputs,
    parse_color,
    parse_margin,
    resolve_pdf_output_path,
    validate_dpi,
    validate_path_str,
    validate_quality,
)

fitz.TOOLS.mupdf_display_errors(False)

AllFramesPolicy = bool | Literal["auto"]

_LOSSY_FORMATS = {"JPEG", "MPO", "WEBP", "HEIF", "AVIF"}
_MULTI_FRAME_FORMATS = {"TIFF", "GIF", "WEBP", "PNG"}
_DEFAULT_SVG_RENDER_DPI = 150.0


@dataclass(frozen=True)
class ImageToPdfResult:
    """Summary of an image-to-PDF conversion operation."""

    output_path: Path
    page_count: int
    source_files: tuple[Path, ...]


def _extract_valid_dpi(img: Image.Image, validated_dpi: float | None) -> tuple[float, float]:
    if validated_dpi is not None:
        return (validated_dpi, validated_dpi)

    raw_dpi = img.info.get("dpi")
    if isinstance(raw_dpi, (tuple, list)) and len(raw_dpi) >= 2:
        try:
            dx, dy = float(raw_dpi[0]), float(raw_dpi[1])
            if (
                math.isfinite(dx)
                and math.isfinite(dy)
                and 10.0 <= dx <= 2400.0
                and 10.0 <= dy <= 2400.0
            ):
                return (dx, dy)
        except (TypeError, ValueError, ZeroDivisionError, OverflowError):
            pass
    return (72.0, 72.0)


def _normalize_to_rgb(img: Image.Image, bg_rgb: tuple[int, int, int]) -> Image.Image:
    """Normalize any Pillow image mode (including I;16, I, F, CMYK, RGBA, P) to RGB."""
    mode = img.mode
    if mode == "RGB":
        return img

    if mode == "L":
        return img.convert("RGB")

    if mode == "1":
        return img.convert("RGB")

    if mode == "P":
        if "transparency" in img.info:
            rgba = img.convert("RGBA")
            canvas = Image.new("RGB", rgba.size, bg_rgb)
            canvas.paste(rgba, mask=rgba.getchannel("A"))
            return canvas
        return img.convert("RGB")

    if mode in ("RGBA", "LA", "PA") or "A" in img.getbands():
        rgba = img.convert("RGBA")
        canvas = Image.new("RGB", rgba.size, bg_rgb)
        canvas.paste(rgba, mask=rgba.getchannel("A"))
        return canvas

    # 16-bit and 32-bit integer grayscale modes (I;16, I;16B, I;16L, I;16N, I)
    if mode.startswith("I;16"):
        img_i = img.convert("I")
        scaled_l = img_i.point(lambda x: x * (1.0 / 257.0)).convert("L")
        return scaled_l.convert("RGB")

    if mode == "I":
        lo, hi = img.getextrema()
        if (
            isinstance(hi, (int, float))
            and math.isfinite(float(hi))
            and math.isfinite(float(lo))
            and hi > 255
        ):
            scale = (255.0 / float(hi)) if hi > 65535 else (1.0 / 257.0)
            offset = -float(lo) * scale if isinstance(lo, (int, float)) and lo < 0 else 0.0
            scaled_l = img.point(lambda x: x * scale + offset).convert("L")
            return scaled_l.convert("RGB")
        return img.convert("L").convert("RGB")

    if mode == "F":
        lo, hi = img.getextrema()
        lo_f, hi_f = float(lo), float(hi)
        if not math.isfinite(lo_f) or not math.isfinite(hi_f):
            raw_floats = struct.unpack(f"<{img.width * img.height}f", img.tobytes())
            cleaned = bytes(
                0
                if math.isnan(v) or v <= 0.0
                else (255 if math.isinf(v) else max(0, min(255, round(v * 255.0 if v <= 1.0 else v))))
                for v in raw_floats
            )
            return Image.frombytes("L", img.size, cleaned).convert("RGB")
        if 0.0 <= lo_f and hi_f <= 1.0:
            return img.point(lambda x: x * 255.0).convert("L").convert("RGB")
        span = hi_f - lo_f
        if span > 0 and math.isfinite(span) and hi_f > 255.0:
            scale = 255.0 / span
            offset = -lo_f * scale
            return img.point(lambda x: x * scale + offset).convert("L").convert("RGB")
        return img.convert("L").convert("RGB")

    # CMYK, YCbCr, LAB, HSV, etc.
    return img.convert("RGB")


def _rotate_pil_clockwise(img: Image.Image, degrees: int) -> Image.Image:
    angle = degrees % 360
    if angle == 0:
        return img
    if angle == 90:
        return img.transpose(Image.Transpose.ROTATE_270)
    if angle == 180:
        return img.transpose(Image.Transpose.ROTATE_180)
    if angle == 270:
        return img.transpose(Image.Transpose.ROTATE_90)
    raise CliError(f"Rotation must be one of 0, 90, 180, 270; got {degrees}")


def _center_crop_to_aspect(img: Image.Image, target_aspect: float) -> Image.Image:
    """Center-crop a PIL image so its width/height matches ``target_aspect`` for cover mode."""
    w, h = img.size
    if w <= 0 or h <= 0 or target_aspect <= 0:
        return img
    current_aspect = w / h
    if abs(current_aspect - target_aspect) < 1e-4:
        return img

    if current_aspect > target_aspect:
        new_w = max(1, round(h * target_aspect))
        left = (w - new_w) // 2
        return img.crop((left, 0, left + new_w, h))

    new_h = max(1, round(w / target_aspect))
    top = (h - new_h) // 2
    return img.crop((0, top, w, top + new_h))


def _clamp_pdf_dims(w_pt: float, h_pt: float) -> tuple[float, float]:
    max_d = max(w_pt, h_pt)
    if max_d > MAX_PDF_PAGE_PT:
        scale = MAX_PDF_PAGE_PT / max_d
        w_pt *= scale
        h_pt *= scale
    min_d = min(w_pt, h_pt)
    if 0 < min_d < MIN_PDF_PAGE_PT:
        scale = MIN_PDF_PAGE_PT / min_d
        if max(w_pt * scale, h_pt * scale) <= MAX_PDF_PAGE_PT:
            w_pt *= scale
            h_pt *= scale
    return (w_pt, h_pt)


def _compute_layout(
    natural_w_pt: float,
    natural_h_pt: float,
    *,
    page_size: PageSize,
    orientation: PageOrientation,
    fit: FitMode,
    margin_pt: float,
) -> tuple[tuple[float, float], fitz.Rect]:
    """Compute ``((page_w_pt, page_h_pt), draw_rect)`` in PDF points."""
    ps_key = page_size.lower()
    if ps_key == "fit":
        if margin_pt > MAX_PDF_PAGE_PT:
            raise CliError(
                f"Margin ({margin_pt:.2f} pt) exceeds maximum allowed PDF page dimension ({MAX_PDF_PAGE_PT:g} pt)."
            )
        clamped_w, clamped_h = _clamp_pdf_dims(natural_w_pt, natural_h_pt)
        page_w = clamped_w + 2.0 * margin_pt
        page_h = clamped_h + 2.0 * margin_pt
        if max(page_w, page_h) > MAX_PDF_PAGE_PT:
            scale = MAX_PDF_PAGE_PT / max(page_w, page_h)
            page_w *= scale
            page_h *= scale
            clamped_w *= scale
            clamped_h *= scale
            margin_pt *= scale
        if clamped_w < 1.0 or clamped_h < 1.0:
            raise CliError(
                f"Margin ({margin_pt:.2f} pt) leaves insufficient drawable area for image."
            )
        return (
            (page_w, page_h),
            fitz.Rect(margin_pt, margin_pt, margin_pt + clamped_w, margin_pt + clamped_h),
        )

    if ps_key not in PAPER_SIZES_PT:
        raise CliError(
            f"Unsupported page_size {page_size!r}; choose from fit, a4, letter, legal."
        )

    short_pt, long_pt = PAPER_SIZES_PT[ps_key]
    orient_key = orientation.lower()
    if orient_key == "portrait":
        page_w, page_h = short_pt, long_pt
    elif orient_key == "landscape":
        page_w, page_h = long_pt, short_pt
    elif orient_key == "auto":
        if natural_w_pt > natural_h_pt:
            page_w, page_h = long_pt, short_pt
        else:
            page_w, page_h = short_pt, long_pt
    else:
        raise CliError(
            f"Unsupported orientation {orientation!r}; choose from auto, portrait, landscape."
        )

    avail_w = page_w - 2.0 * margin_pt
    avail_h = page_h - 2.0 * margin_pt
    if avail_w <= 0 or avail_h <= 0:
        raise CliError(
            f"Margin ({margin_pt:.2f} pt) leaves no drawable space on {ps_key.upper()} page."
        )

    fit_key = fit.lower()
    if fit_key in ("stretch", "cover"):
        return (
            (page_w, page_h),
            fitz.Rect(margin_pt, margin_pt, margin_pt + avail_w, margin_pt + avail_h),
        )
    if fit_key == "contain":
        scale = min(avail_w / natural_w_pt, avail_h / natural_h_pt)
        draw_w = natural_w_pt * scale
        draw_h = natural_h_pt * scale
        x0 = margin_pt + (avail_w - draw_w) / 2.0
        y0 = margin_pt + (avail_h - draw_h) / 2.0
        return ((page_w, page_h), fitz.Rect(x0, y0, x0 + draw_w, y0 + draw_h))

    raise CliError(f"Unsupported fit mode {fit!r}; choose from contain, cover, stretch.")


def _should_expand_frames(fmt: str | None, n_frames: int, all_frames: AllFramesPolicy) -> bool:
    if n_frames <= 1 or fmt not in _MULTI_FRAME_FORMATS:
        return False
    if all_frames is True:
        return True
    if all_frames is False:
        return False
    return fmt == "TIFF"


def _rasterize_svg_to_pil(
    svg_path: Path,
    requested_dpi: float | None,
) -> tuple[Image.Image, tuple[float, float]]:
    """Render an SVG/SVGZ file via PyMuPDF at ``requested_dpi`` into an RGBA PIL Image."""
    svg_bytes = read_svg_bytes(svg_path)
    render_dpi = requested_dpi if requested_dpi is not None else _DEFAULT_SVG_RENDER_DPI
    try:
        with fitz.open(stream=svg_bytes, filetype="svg") as svg_doc:
            if len(svg_doc) == 0:
                raise CorruptDocumentError(f"SVG file '{svg_path}' contains no renderable page.")
            rect = svg_doc[0].rect
            rect_w_pt = float(rect.width)
            rect_h_pt = float(rect.height)
            pix = svg_doc[0].get_pixmap(dpi=max(1, round(render_dpi)), alpha=True)
            if pix.width <= 0 or pix.height <= 0 or rect_w_pt <= 0 or rect_h_pt <= 0:
                raise CorruptDocumentError(
                    f"SVG file '{svg_path}' rendered with invalid dimensions ({pix.width}x{pix.height})."
                )
            pil_img = Image.frombytes("RGBA", (pix.width, pix.height), pix.samples)
            eff_dpi_x = pix.width * 72.0 / rect_w_pt
            eff_dpi_y = pix.height * 72.0 / rect_h_pt
            pil_img.info["dpi"] = (eff_dpi_x, eff_dpi_y)
            return (pil_img, (eff_dpi_x, eff_dpi_y))
    except CorruptDocumentError:
        raise
    except Exception as exc:
        if isinstance(exc, CliError):
            raise
        raise CorruptDocumentError(f"Failed to render SVG '{svg_path}': {exc}") from exc


def append_image_to_doc(
    doc: fitz.Document,
    source: str | os.PathLike[str] | Image.Image,
    *,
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
) -> int:
    """Append one or more PDF pages from an image source into an open ``fitz.Document``."""
    ensure_image_plugins()
    validated_dpi = validate_dpi(dpi)
    validated_quality = validate_quality(quality)
    effective_quality = 90 if validated_quality is None else validated_quality
    margin_pt = parse_margin(margin)
    bg_rgb = parse_color(bg_color)

    if isinstance(rotate, bool) or not isinstance(rotate, int) or rotate % 360 not in (0, 90, 180, 270):
        raise CliError(f"rotate must be one of 0, 90, 180, 270; got {rotate!r}")

    source_path: Path | None = None
    raw_bytes: bytes | None = None
    svg_effective_dpi: tuple[float, float] | None = None

    if isinstance(source, Image.Image):
        opened = source.copy()
        orig_format = source.format
    else:
        source_path = validate_path_str(source, "input image")
        if not source_path.exists():
            raise CliError(f"Input image not found: {source_path}")
        if not source_path.is_file():
            raise CorruptDocumentError(f"Input image path is not a regular file: {source_path}")

        if is_svg_file(source_path):
            opened, svg_effective_dpi = _rasterize_svg_to_pil(source_path, validated_dpi)
            orig_format = "SVG"
        else:
            try:
                raw_bytes = source_path.read_bytes()
                if not raw_bytes:
                    raise CorruptDocumentError(f"Cannot decode image '{source_path}': file is empty (0 bytes)")
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    opened = Image.open(io.BytesIO(raw_bytes))
            except CorruptDocumentError:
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
            ) as exc:
                cleaned_msg = re.sub(r"\s*<_io\.BytesIO object at 0x[0-9a-fA-F]+>", "", str(exc)).strip()
                raise CorruptDocumentError(
                    f"Cannot decode image '{source_path}': {cleaned_msg or type(exc).__name__}"
                ) from exc
            orig_format = opened.format

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            n_frames = int(getattr(opened, "n_frames", 1) or 1)
        expand = _should_expand_frames(orig_format, n_frames, all_frames)
        frame_indices = range(n_frames) if expand else range(1)

        pages_added = 0
        bg_norm = (bg_rgb[0] / 255.0, bg_rgb[1] / 255.0, bg_rgb[2] / 255.0)

        for frame_idx in frame_indices:
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    if frame_idx > 0:
                        opened.seek(frame_idx)
                    frame = opened.copy()
            except (
                UnidentifiedImageError,
                Image.DecompressionBombError,
                Image.DecompressionBombWarning,
                EOFError,
                OSError,
                SyntaxError,
                ValueError,
                ZeroDivisionError,
                struct.error,
                zlib.error,
                IndexError,
                TypeError,
            ) as exc:
                raise CorruptDocumentError(
                    f"Failed decoding frame {frame_idx + 1} of '{source_path or 'image'}': {exc}"
                ) from exc

            if frame.width <= 0 or frame.height <= 0:
                raise CorruptDocumentError(f"Image has invalid size {frame.size}")

            if svg_effective_dpi is not None:
                frame_dpi = svg_effective_dpi
            else:
                frame_dpi = _extract_valid_dpi(frame, validated_dpi)

            exif_orient: int | None = None
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore", UserWarning)
                    raw_orient = (
                        opened.getexif().get(0x0112)
                        if frame_idx == 0
                        else frame.getexif().get(0x0112)
                    )
                if isinstance(raw_orient, int) and not isinstance(raw_orient, bool):
                    exif_orient = raw_orient
            except Exception:
                exif_orient = None

            needs_exif = bool(auto_orient and exif_orient is not None and 2 <= exif_orient <= 8)

            if needs_exif and exif_orient is not None:
                try:
                    with warnings.catch_warnings():
                        warnings.simplefilter("ignore", UserWarning)
                        if frame.getexif().get(0x0112) is None:
                            exif_obj = frame.getexif()
                            exif_obj[0x0112] = exif_orient
                            frame.info["exif"] = exif_obj.tobytes()
                        transposed = ImageOps.exif_transpose(frame)
                    if transposed is not None:
                        if exif_orient in (5, 6, 7, 8):
                            frame_dpi = (frame_dpi[1], frame_dpi[0])
                        frame = transposed
                except Exception:
                    needs_exif = False

            had_passthrough_mode = frame.mode in ("RGB", "L")
            try:
                if not had_passthrough_mode:
                    frame = _normalize_to_rgb(frame, bg_rgb)
            except (OSError, ValueError, TypeError, ZeroDivisionError, struct.error) as exc:
                raise CorruptDocumentError(
                    f"Failed normalizing color mode '{frame.mode}' for '{source_path or 'image'}': {exc}"
                ) from exc

            angle = rotate % 360
            if angle != 0:
                frame = _rotate_pil_clockwise(frame, angle)
                if angle in (90, 270):
                    frame_dpi = (frame_dpi[1], frame_dpi[0])

            natural_w_pt = frame.width * 72.0 / frame_dpi[0]
            natural_h_pt = frame.height * 72.0 / frame_dpi[1]

            (page_w, page_h), draw_rect = _compute_layout(
                natural_w_pt,
                natural_h_pt,
                page_size=page_size,
                orientation=orientation,
                fit=fit,
                margin_pt=margin_pt,
            )

            cropped_for_cover = False
            if fit.lower() == "cover" and page_size.lower() != "fit":
                target_aspect = draw_rect.width / draw_rect.height
                cropped = _center_crop_to_aspect(frame, target_aspect)
                if cropped.size != frame.size:
                    frame = cropped
                    cropped_for_cover = True

            can_passthrough_jpeg = (
                raw_bytes is not None
                and n_frames == 1
                and orig_format == "JPEG"
                and not needs_exif
                and had_passthrough_mode
                and angle == 0
                and not cropped_for_cover
                and validated_quality is None
            )

            if can_passthrough_jpeg and raw_bytes is not None:
                stream_bytes = raw_bytes
            else:
                use_jpeg = (orig_format in _LOSSY_FORMATS) or (validated_quality is not None)
                out_buf = io.BytesIO()
                if use_jpeg:
                    if frame.mode not in ("RGB", "L"):
                        frame = _normalize_to_rgb(frame, bg_rgb)
                    save_kwargs: dict[str, object] = {
                        "format": "JPEG",
                        "quality": effective_quality,
                        "optimize": True,
                    }
                    if effective_quality >= 90 and frame.mode == "RGB":
                        save_kwargs["subsampling"] = 0
                    frame.save(out_buf, **save_kwargs)
                else:
                    frame.save(out_buf, format="PNG", compress_level=6)
                stream_bytes = out_buf.getvalue()

            try:
                page = doc.new_page(width=page_w, height=page_h)
                if bg_rgb != (255, 255, 255):
                    page.draw_rect(page.rect, color=None, fill=bg_norm)
                page.insert_image(draw_rect, stream=stream_bytes, keep_proportion=False)
            except Exception as exc:
                if isinstance(exc, CliError):
                    raise
                raise CorruptDocumentError(
                    f"Failed embedding image '{source_path or 'image'}' into PDF: {exc}"
                ) from exc
            pages_added += 1

        return pages_added
    finally:
        opened.close()


def images_to_pdf(
    inputs: Sequence[str | os.PathLike[str] | Image.Image],
    output: str | os.PathLike[str],
    *,
    sort: SortMode = "none",
    reverse: bool = False,
    recursive: bool = True,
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
) -> ImageToPdfResult:
    """Convert one or more images (files, directories, globs, or PIL Images) into a PDF."""
    validate_dpi(dpi)
    validate_quality(quality)
    parse_margin(margin)
    parse_color(bg_color)
    if isinstance(rotate, bool) or not isinstance(rotate, int) or rotate % 360 not in (0, 90, 180, 270):
        raise CliError(f"rotate must be one of 0, 90, 180, 270; got {rotate!r}")

    if not inputs:
        raise NoInputsFoundError("No input images were provided.")

    out_path = resolve_pdf_output_path(output)

    items: list[Path | Image.Image] = []
    source_files: list[Path] = []

    if all(not isinstance(x, Image.Image) for x in inputs):
        expanded = expand_inputs(
            inputs,  # type: ignore[arg-type]
            allowed_extensions=IMAGE_EXTENSIONS,
            recursive=recursive,
            sort=sort,
            reverse=reverse,
        )
        items.extend(expanded)
        source_files.extend(expanded)
    else:
        for entry in inputs:
            if isinstance(entry, Image.Image):
                items.append(entry)
            else:
                sub = expand_inputs(
                    [entry],
                    allowed_extensions=IMAGE_EXTENSIONS,
                    recursive=recursive,
                    sort=sort,
                    reverse=False,
                )
                items.extend(sub)
                source_files.extend(sub)
        if reverse:
            items.reverse()
            source_files.reverse()

    if not items:
        raise NoInputsFoundError("No supported image files found to convert.")

    try:
        with fitz.open() as doc:
            total_pages = 0
            for item in items:
                total_pages += append_image_to_doc(
                    doc,
                    item,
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
            doc.set_metadata(meta)

            pdf_bytes = doc.tobytes(garbage=3, deflate=True)

        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(pdf_bytes)
    except CliError:
        raise
    except Exception as exc:
        raise CliError(f"Failed to write output PDF '{out_path}': {exc}") from exc

    return ImageToPdfResult(
        output_path=out_path,
        page_count=total_pages,
        source_files=tuple(source_files),
    )
