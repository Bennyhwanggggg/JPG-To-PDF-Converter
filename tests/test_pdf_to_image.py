"""Tests for PDF -> Images rendering across target formats, DPIs, and page ranges."""

from __future__ import annotations

from pathlib import Path

from PIL import Image
import pytest

from conftest import make_raster_image, make_sample_pdf
from imgpdf import get_supported_capabilities, images_to_pdf, pdf_to_images


class TestPdfToImages:
    @pytest.mark.parametrize(
        "target_fmt",
        ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "gif", "ico", "ppm"],
    )
    def test_render_pdf_to_all_standard_image_formats(
        self,
        tmp_path: Path,
        target_fmt: str,
    ) -> None:
        src_pdf = make_sample_pdf(tmp_path / "deck.pdf", [(216.0, 288.0), (288.0, 216.0)])
        out_dir = tmp_path / f"out_{target_fmt}"

        res = pdf_to_images(
            src_pdf,
            out_dir,
            fmt=target_fmt,
            dpi=100,
            quality=88,
            prefix="slide",
        )

        assert len(res.output_paths) == 2
        assert res.pages_rendered == (1, 2)
        for img_path in res.output_paths:
            assert img_path.is_file()
            assert img_path.name.startswith("slide_page_")
            with Image.open(img_path) as decoded:
                assert decoded.width > 0 and decoded.height > 0
                if target_fmt == "ico":
                    assert decoded.width <= 256 and decoded.height <= 256

    def test_render_pdf_to_heic_and_avif_when_supported(self, tmp_path: Path) -> None:
        src_pdf = make_sample_pdf(tmp_path / "one.pdf", [(144.0, 144.0)])
        caps = get_supported_capabilities()
        if caps["avif"]:
            r_avif = pdf_to_images(src_pdf, tmp_path / "avif", fmt="avif", dpi=72)
            assert r_avif.output_paths[0].suffix == ".avif"
        if caps["heic"]:
            r_heic = pdf_to_images(src_pdf, tmp_path / "heic", fmt="heic", dpi=72)
            assert r_heic.output_paths[0].suffix == ".heic"

    def test_dpi_scaling_and_page_range_selection(self, tmp_path: Path) -> None:
        # 5 pages of 72x144 pt (1x2 inches)
        src_pdf = make_sample_pdf(tmp_path / "five.pdf", [(72.0, 144.0)] * 5)

        res_72 = pdf_to_images(src_pdf, tmp_path / "d72", fmt="png", dpi=72, pages="1-2,5")
        res_300 = pdf_to_images(src_pdf, tmp_path / "d300", fmt="png", dpi=300, pages="1-2,5")

        assert res_72.pages_rendered == (1, 2, 5)
        assert res_300.pages_rendered == (1, 2, 5)

        with Image.open(res_72.output_paths[0]) as im72:
            assert im72.size == (72, 144)
        with Image.open(res_300.output_paths[0]) as im300:
            assert im300.size == (300, 600)

    def test_round_trip_image_to_pdf_to_image(self, tmp_path: Path) -> None:
        orig_png = make_raster_image(
            tmp_path / "orig.png",
            fmt="PNG",
            size=(180, 120),
            mode="RGB",
            color=(220, 40, 60),
        )
        mid_pdf = tmp_path / "mid.pdf"
        images_to_pdf([orig_png], mid_pdf, page_size="fit", dpi=72)

        back = pdf_to_images(mid_pdf, tmp_path / "roundtrip", fmt="png", dpi=72)
        assert len(back.output_paths) == 1
        with Image.open(back.output_paths[0]) as rt_img:
            assert rt_img.size == (180, 120)
            center_r, center_g, center_b = rt_img.getpixel((90, 60))
            assert center_r > 200 and center_g < 60 and center_b < 80
