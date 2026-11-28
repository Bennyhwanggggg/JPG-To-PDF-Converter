"""Shared pytest fixtures and synthetic multi-format image/PDF builders."""

from __future__ import annotations

import array
import gzip
from pathlib import Path

from PIL import Image, ImageDraw
import pymupdf as fitz
from pypdf import PdfWriter


def make_raster_image(
    path: Path,
    *,
    fmt: str = "JPEG",
    size: tuple[int, int] = (240, 180),
    mode: str = "RGB",
    color: tuple[int, ...] | int = (40, 120, 210),
    exif_orientation: int | None = None,
    dpi: tuple[int, int] | None = None,
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new(mode, size, color=color)
    if mode in ("RGB", "RGBA"):
        draw = ImageDraw.Draw(img)
        outline = (255, 255, 255, 255) if mode == "RGBA" else (255, 255, 255)
        draw.rectangle([8, 8, size[0] - 8, size[1] - 8], outline=outline, width=3)

    save_kwargs: dict[str, object] = {"format": fmt}
    if fmt == "JPEG":
        save_kwargs["quality"] = 92
    if exif_orientation is not None:
        exif = img.getexif()
        exif[0x0112] = exif_orientation
        save_kwargs["exif"] = exif
    if dpi is not None:
        save_kwargs["dpi"] = dpi

    img.save(path, **save_kwargs)
    return path


def make_16bit_grayscale_tiff(path: Path, size: tuple[int, int] = (120, 80)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    total = size[0] * size[1]
    samples = array.array("H", [int(i * 65535 / max(1, total - 1)) for i in range(total)])
    img16 = Image.frombytes("I;16", size, samples.tobytes())
    img16.save(path, format="TIFF")
    return path


def make_svg(
    path: Path,
    width: int = 200,
    height: int = 100,
    fill: str = "#1e88e5",
    compressed: bool = False,
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    svg_xml = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">'
        f'<circle cx="{width // 2}" cy="{height // 2}" r="{min(width, height) // 3}" fill="{fill}"/>'
        f"</svg>"
    ).encode("utf-8")
    if compressed:
        path.write_bytes(gzip.compress(svg_xml))
    else:
        path.write_bytes(svg_xml)
    return path


def make_sample_pdf(
    path: Path,
    page_sizes: list[tuple[float, float]] | None = None,
    *,
    title: str = "Sample PDF",
    author: str = "Test Suite",
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    sizes = page_sizes or [(300.0, 400.0), (300.0, 400.0), (400.0, 300.0)]
    palette = [(0.85, 0.2, 0.2), (0.2, 0.7, 0.3), (0.2, 0.35, 0.85), (0.8, 0.65, 0.15)]

    with fitz.open() as doc:
        for idx, (w, h) in enumerate(sizes):
            page = doc.new_page(width=w, height=h)
            fill = palette[idx % len(palette)]
            page.draw_rect(fitz.Rect(20, 20, w - 20, h - 20), color=fill, fill=fill)
            page.insert_text((36, h / 2), f"Page {idx + 1}", fontsize=20, color=(1, 1, 1))
        doc.set_metadata({"title": title, "author": author})
        doc.save(str(path))
    return path


def make_encrypted_pdf(path: Path, password: str = "secret123") -> Path:
    plain = path.with_name(f"_plain_{path.name}")
    make_sample_pdf(plain, [(200.0, 250.0), (200.0, 250.0)])
    writer = PdfWriter(clone_from=str(plain))
    writer.encrypt(password)
    with path.open("wb") as fh:
        writer.write(fh)
    plain.unlink(missing_ok=True)
    return path
