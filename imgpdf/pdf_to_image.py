"""PDF -> Image multi-format rendering engine."""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path

from PIL import Image
import pymupdf as fitz

from imgpdf.formats import ensure_image_plugins, resolve_output_image_format
from imgpdf.utils import (
    CliError,
    CorruptDocumentError,
    ensure_output_directory,
    parse_page_spec,
    validate_dpi,
    validate_path_str,
    validate_quality,
)


fitz.TOOLS.mupdf_display_errors(False)


@dataclass(frozen=True)
class PdfToImagesResult:
    """Summary of rendering PDF pages to raster image files."""

    input_path: Path
    output_paths: tuple[Path, ...]
    pages_rendered: tuple[int, ...]
    image_format: str
    dpi: float


def _save_rendered_image(
    img: Image.Image,
    dest: Path,
    pil_format: str,
    quality: int,
) -> None:
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)

        if pil_format == "JPEG":
            rgb = img.convert("RGB")
            save_kwargs: dict[str, object] = {
                "format": "JPEG",
                "quality": quality,
                "optimize": True,
            }
            if quality >= 90:
                save_kwargs["subsampling"] = 0
            rgb.save(dest, **save_kwargs)
            return

        if pil_format == "WEBP":
            img.save(dest, format="WEBP", quality=quality)
            return

        if pil_format in ("AVIF", "HEIF"):
            img.save(dest, format=pil_format, quality=quality)
            return

        if pil_format == "GIF":
            paletted = img.convert("RGB").quantize(colors=256)
            paletted.save(dest, format="GIF")
            return

        if pil_format == "ICO":
            ico_img = img.convert("RGBA")
            ico_img.thumbnail((256, 256), Image.Resampling.LANCZOS)
            ico_img.save(dest, format="ICO", sizes=[ico_img.size])
            return

        if pil_format in ("BMP", "PPM"):
            img.convert("RGB").save(dest, format=pil_format)
            return

        if pil_format == "TIFF":
            img.save(dest, format="TIFF", compression="tiff_adobe_deflate")
            return

        img.save(dest, format=pil_format)
    except (OSError, ValueError) as exc:
        raise CliError(f"Failed to save rendered image '{dest}': {exc}") from exc


def pdf_to_images(
    pdf_path: str | os.PathLike[str],
    output_dir: str | os.PathLike[str] = ".",
    *,
    fmt: str = "png",
    dpi: float = 150.0,
    pages: str | None = "all",
    quality: int = 90,
    prefix: str | None = None,
) -> PdfToImagesResult:
    """Render selected pages of a PDF file to raster images in ``output_dir``."""
    ensure_image_plugins()
    validated_dpi = validate_dpi(dpi)
    assert validated_dpi is not None
    validated_quality = validate_quality(quality)
    assert validated_quality is not None

    src = validate_path_str(pdf_path, "input PDF")
    if not src.exists():
        raise CliError(f"Input PDF not found: {src}")
    if not src.is_file():
        raise CorruptDocumentError(f"Input PDF path is not a regular file: {src}")

    if not isinstance(fmt, str) or not fmt.strip():
        raise CliError(f"Invalid output image format {fmt!r}.")
    pil_format, ext = resolve_output_image_format(fmt)

    try:
        with fitz.open(str(src)) as doc:
            if doc.needs_pass or doc.is_encrypted:
                raise CorruptDocumentError(
                    f"PDF '{src}' is password-protected / encrypted and cannot be rendered."
                )
            if not doc.is_pdf:
                raise CorruptDocumentError(f"File '{src}' is not a valid PDF document.")

            total_pages = len(doc)
            if total_pages == 0:
                raise CorruptDocumentError(f"PDF '{src}' contains 0 pages.")
            selected_indices = parse_page_spec(pages, total_pages)
            out_root = ensure_output_directory(output_dir)

            raw_prefix = prefix if prefix is not None else src.stem
            if "\x00" in raw_prefix:
                raise CliError("Invalid --prefix: contains embedded NUL byte.")
            file_prefix = Path(raw_prefix).name or src.stem or "page"
            pad_width = max(3, len(str(total_pages)))

            written_paths: list[Path] = []
            rendered_1based: list[int] = []
            seen_names: dict[str, int] = {}

            for page_idx in selected_indices:
                page = doc[page_idx]
                pix = page.get_pixmap(dpi=max(1, round(validated_dpi)), alpha=False)
                if pix.width <= 0 or pix.height <= 0:
                    raise CorruptDocumentError(
                        f"PDF '{src}' page {page_idx + 1} rendered with invalid dimensions ({pix.width}x{pix.height})."
                    )
                pil_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                pil_img.info["dpi"] = (validated_dpi, validated_dpi)

                page_num = page_idx + 1
                base_stem = f"{file_prefix}_page_{page_num:0{pad_width}d}"
                count = seen_names.get(base_stem, 0)
                seen_names[base_stem] = count + 1
                final_stem = base_stem if count == 0 else f"{base_stem}_{count + 1}"
                dest = out_root / f"{final_stem}{ext}"

                _save_rendered_image(pil_img, dest, pil_format, validated_quality)
                written_paths.append(dest)
                rendered_1based.append(page_num)

            return PdfToImagesResult(
                input_path=src,
                output_paths=tuple(written_paths),
                pages_rendered=tuple(rendered_1based),
                image_format=pil_format,
                dpi=validated_dpi,
            )
    except CliError:
        raise
    except Exception as exc:
        raise CorruptDocumentError(f"Failed to read or render PDF '{src}': {exc}") from exc
