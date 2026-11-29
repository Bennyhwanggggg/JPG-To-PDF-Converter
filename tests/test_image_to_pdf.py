"""Tests for multi-format Image -> PDF conversion, layout, color modes, EXIF, and SVG."""

from __future__ import annotations

import hashlib
import os
from pathlib import Path

from PIL import Image
from pypdf import PdfReader
import pytest

from conftest import make_16bit_grayscale_tiff, make_raster_image, make_svg
from imgpdf import (
    IMAGE_EXTENSIONS,
    get_supported_capabilities,
    images_to_pdf,
    pdf_to_images,
)
from imgpdf.utils import PAPER_SIZES_PT


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class TestFormatCoverageImageToPdf:
    @pytest.mark.parametrize(
        ("filename", "pil_fmt", "mode", "color"),
        [
            ("sample.jpg", "JPEG", "RGB", (200, 60, 40)),
            ("sample.jpeg", "JPEG", "RGB", (40, 160, 90)),
            ("sample.png", "PNG", "RGBA", (30, 120, 220, 160)),
            ("sample.webp", "WEBP", "RGBA", (180, 50, 180, 200)),
            ("sample.gif", "GIF", "RGB", (240, 160, 20)),
            ("sample.bmp", "BMP", "RGB", (60, 90, 140)),
            ("sample.tiff", "TIFF", "RGB", (90, 180, 120)),
            ("sample.ppm", "PPM", "RGB", (140, 70, 50)),
            ("sample.pgm", "PPM", "L", 160),
            ("sample.pbm", "PPM", "1", 1),
        ],
    )
    def test_each_raster_format_converts_to_pdf(
        self,
        tmp_path: Path,
        filename: str,
        pil_fmt: str,
        mode: str,
        color: tuple[int, ...] | int,
    ) -> None:
        img_path = make_raster_image(
            tmp_path / filename,
            fmt=pil_fmt,
            size=(220, 160),
            mode=mode,
            color=color,
        )
        out_pdf = tmp_path / "out.pdf"
        res = images_to_pdf([img_path], out_pdf, dpi=72)

        assert res.page_count == 1
        reader = PdfReader(str(out_pdf))
        assert len(reader.pages) == 1
        assert float(reader.pages[0].mediabox.width) == pytest.approx(220.0, abs=1.0)
        assert float(reader.pages[0].mediabox.height) == pytest.approx(160.0, abs=1.0)

    def test_ico_multi_resolution_produces_single_pdf_page(self, tmp_path: Path) -> None:
        ico_path = tmp_path / "app.ico"
        icon = Image.new("RGBA", (128, 128), (20, 130, 240, 255))
        icon.save(ico_path, format="ICO", sizes=[(16, 16), (32, 32), (64, 64), (128, 128)])

        out_pdf = tmp_path / "icon.pdf"
        res = images_to_pdf([ico_path], out_pdf)
        assert res.page_count == 1
        assert len(PdfReader(str(out_pdf)).pages) == 1

    def test_heic_and_avif_when_supported(self, tmp_path: Path) -> None:
        caps = get_supported_capabilities()
        inputs: list[Path] = []
        if caps["heic"]:
            heic = make_raster_image(tmp_path / "photo.heic", fmt="HEIF", size=(180, 120))
            inputs.append(heic)
        if caps["avif"]:
            avif = make_raster_image(tmp_path / "photo.avif", fmt="AVIF", size=(180, 120))
            inputs.append(avif)

        assert inputs, "Expected HEIC or AVIF wheel support"
        out_pdf = tmp_path / "modern.pdf"
        res = images_to_pdf(inputs, out_pdf)
        assert res.page_count == len(inputs)
        assert len(PdfReader(str(out_pdf)).pages) == len(inputs)

    def test_svg_and_svgz_conversion_and_dpi_scaling(self, tmp_path: Path) -> None:
        assert ".svg" in IMAGE_EXTENSIONS
        svg_file = make_svg(tmp_path / "badge.svg", width=240, height=120, fill="#d81b60")
        svgz_file = make_svg(
            tmp_path / "badge_compressed.svgz",
            width=180,
            height=90,
            fill="#43a047",
            compressed=True,
        )

        out_pdf = tmp_path / "vectors.pdf"
        res = images_to_pdf([svg_file, svgz_file], out_pdf, dpi=300, bg_color="#F5F5F5")

        assert res.page_count == 2
        reader = PdfReader(str(out_pdf))
        assert len(reader.pages) == 2
        p0, p1 = reader.pages[0].mediabox, reader.pages[1].mediabox
        assert (float(p0.width), float(p0.height)) == pytest.approx((240.0, 120.0), abs=0.5)
        assert (float(p1.width), float(p1.height)) == pytest.approx((180.0, 90.0), abs=0.5)

    def test_multipage_tiff_and_animated_gif_frame_policies(self, tmp_path: Path) -> None:
        tiff_path = tmp_path / "scan.tiff"
        t_frames = [Image.new("RGB", (200, 260), (i * 70, 90, 160)) for i in range(3)]
        t_frames[0].save(tiff_path, format="TIFF", save_all=True, append_images=t_frames[1:])

        gif_path = tmp_path / "anim.gif"
        g_frames = [Image.new("RGB", (140, 140), (200, i * 60, 80)) for i in range(4)]
        g_frames[0].save(gif_path, format="GIF", save_all=True, append_images=g_frames[1:])

        # Default "auto": expands 3-page TIFF, keeps 1 frame for GIF -> 4 pages
        pdf_auto = tmp_path / "auto.pdf"
        assert images_to_pdf([tiff_path, gif_path], pdf_auto).page_count == 4

        # all_frames=True: expands both -> 3 + 4 = 7 pages
        pdf_all = tmp_path / "all.pdf"
        assert images_to_pdf([tiff_path, gif_path], pdf_all, all_frames=True).page_count == 7

        # all_frames=False: first frame only for both -> 1 + 1 = 2 pages
        pdf_single = tmp_path / "single.pdf"
        assert images_to_pdf([tiff_path, gif_path], pdf_single, all_frames=False).page_count == 2


class TestColorModesAndExif:
    def test_16bit_grayscale_i16_preserves_midtone_gradient(self, tmp_path: Path) -> None:
        src_16 = make_16bit_grayscale_tiff(tmp_path / "xray_16bit.tiff", size=(200, 100))
        out_pdf = tmp_path / "xray.pdf"
        res = images_to_pdf([src_16], out_pdf)
        assert res.page_count == 1

        # Render PDF back to PNG and confirm midtones are around ~128 (NOT clipped to 255!)
        rendered = pdf_to_images(out_pdf, tmp_path / "rendered", fmt="png", dpi=72)
        with Image.open(rendered.output_paths[0]) as r_img:
            top_left = r_img.getpixel((2, 2))[0]
            middle = r_img.getpixel((r_img.width // 2, r_img.height // 2))[0]
            bottom_right = r_img.getpixel((r_img.width - 3, r_img.height - 3))[0]
        assert top_left < 25
        assert 95 <= middle <= 160
        assert bottom_right > 230

    def test_cmyk_and_palette_transparency_and_rgba_background(self, tmp_path: Path) -> None:
        cmyk_jpg = make_raster_image(
            tmp_path / "print_cmyk.jpg",
            fmt="JPEG",
            size=(180, 140),
            mode="CMYK",
            color=(0, 200, 200, 10),
        )
        transparent_png = Image.new("RGBA", (100, 100), (10, 20, 30, 0))
        trans_path = tmp_path / "clear.png"
        transparent_png.save(trans_path, format="PNG")

        pal = Image.new("P", (100, 100), 0)
        pal.putpalette([i % 256 for i in range(768)])
        pal.info["transparency"] = 0
        pal_path = tmp_path / "pal_trans.png"
        pal.save(pal_path, format="PNG")

        out_pdf = tmp_path / "modes.pdf"
        res = images_to_pdf([cmyk_jpg, trans_path, pal_path], out_pdf, bg_color="#00FF00")
        assert res.page_count == 3

        rendered = pdf_to_images(out_pdf, tmp_path / "check_bg", fmt="png", dpi=72, pages="2")
        with Image.open(rendered.output_paths[0]) as page2_img:
            r, g, b = page2_img.getpixel((50, 50))
            assert g > 240 and r < 15 and b < 15

    @pytest.mark.parametrize(
        ("exif_tag", "expected_wh"),
        [
            (1, (360, 180)),
            (3, (360, 180)),
            (6, (180, 360)),
            (8, (180, 360)),
        ],
    )
    def test_exif_auto_orientation_and_non_destructive_inputs(
        self,
        tmp_path: Path,
        exif_tag: int,
        expected_wh: tuple[int, int],
    ) -> None:
        jpg = make_raster_image(
            tmp_path / f"cam_{exif_tag}.jpg",
            fmt="JPEG",
            size=(360, 180),
            exif_orientation=exif_tag,
        )
        digest_before = _sha256(jpg)
        out_pdf = tmp_path / f"cam_{exif_tag}.pdf"

        images_to_pdf([jpg], out_pdf, auto_orient=True)
        assert _sha256(jpg) == digest_before

        box = PdfReader(str(out_pdf)).pages[0].mediabox
        assert (round(float(box.width)), round(float(box.height))) == expected_wh


class TestOrderingLayoutAndMetadata:
    def test_sorting_modes_globs_and_reverse(self, tmp_path: Path) -> None:
        folder = tmp_path / "imgs"
        f1 = make_raster_image(folder / "img10.jpg", size=(110, 200))
        f2 = make_raster_image(folder / "img2.jpg", size=(102, 200))
        f3 = make_raster_image(folder / "img1.jpg", size=(101, 200))

        os.utime(f1, (1_700_000_100, 1_700_000_100))
        os.utime(f2, (1_700_000_200, 1_700_000_200))
        os.utime(f3, (1_700_000_300, 1_700_000_300))

        # Exact caller order (sort="none")
        p_exact = tmp_path / "exact.pdf"
        images_to_pdf([f1, f3, f2], p_exact, sort="none")
        assert [round(float(p.mediabox.width)) for p in PdfReader(str(p_exact)).pages] == [
            110,
            101,
            102,
        ]

        # Lexicographical name sort + glob
        p_name = tmp_path / "name.pdf"
        images_to_pdf([str(folder / "*.jpg")], p_name, sort="name")
        assert [round(float(p.mediabox.width)) for p in PdfReader(str(p_name)).pages] == [
            101,
            110,
            102,
        ]

        # Mtime sort reversed
        p_mtime = tmp_path / "mtime.pdf"
        images_to_pdf([folder], p_mtime, sort="mtime", reverse=True)
        assert [round(float(p.mediabox.width)) for p in PdfReader(str(p_mtime)).pages] == [
            101,
            102,
            110,
        ]

    @pytest.mark.parametrize("fit_mode", ["contain", "cover", "stretch"])
    @pytest.mark.parametrize("paper", ["a4", "letter", "legal"])
    def test_paper_presets_fit_modes_margins_rotation_and_metadata(
        self,
        tmp_path: Path,
        fit_mode: str,
        paper: str,
    ) -> None:
        img = make_raster_image(tmp_path / "wide.png", fmt="PNG", size=(500, 250))
        out_pdf = tmp_path / f"{paper}_{fit_mode}.pdf"

        images_to_pdf(
            [img],
            out_pdf,
            page_size=paper,  # type: ignore[arg-type]
            orientation="auto",
            margin="10mm",
            fit=fit_mode,  # type: ignore[arg-type]
            rotate=90,  # 500x250 rotated 90° -> 250x500 portrait!
            quality=85,
            title="Spec Sheet",
            author="QA Bot",
        )

        reader = PdfReader(str(out_pdf))
        short_pt, long_pt = PAPER_SIZES_PT[paper]
        box = reader.pages[0].mediabox
        assert (float(box.width), float(box.height)) == pytest.approx((short_pt, long_pt), abs=0.5)
        assert reader.metadata is not None
        assert reader.metadata.title == "Spec Sheet"
        assert reader.metadata.author == "QA Bot"
