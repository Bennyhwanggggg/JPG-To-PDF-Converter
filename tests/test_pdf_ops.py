"""Tests for mixed PDF+Image+SVG merge, split, rotate, and info operations."""

from __future__ import annotations

from pathlib import Path

from PIL import Image
from pypdf import PdfReader
import pytest

from conftest import make_raster_image, make_sample_pdf, make_svg
from imgpdf import inspect_file, merge_documents, rotate_pdf, split_pdf


class TestMergeMixedDocuments:
    def test_merge_mixed_pdfs_page_slices_png_tiff_and_svg_in_exact_order(
        self,
        tmp_path: Path,
    ) -> None:
        pdf_a = make_sample_pdf(
            tmp_path / "a.pdf",
            [(201.0, 300.0), (202.0, 300.0), (203.0, 300.0), (204.0, 300.0)],
        )
        svg_mid = make_svg(tmp_path / "divider.svg", width=250, height=150)
        png_mid = make_raster_image(tmp_path / "photo.png", fmt="PNG", size=(260, 300))

        tiff_multi = tmp_path / "two_page.tiff"
        f0 = Image.new("RGB", (270, 300), (50, 120, 200))
        f1 = Image.new("RGB", (271, 300), (80, 160, 100))
        f0.save(tiff_multi, format="TIFF", save_all=True, append_images=[f1])

        pdf_b = make_sample_pdf(tmp_path / "b.pdf", [(280.0, 300.0), (281.0, 300.0)])

        out_pdf = tmp_path / "merged.pdf"
        res = merge_documents(
            [
                f"{pdf_a}:1,3-4",  # 3 pages: widths 201, 203, 204
                svg_mid,           # 1 page: width 250
                png_mid,           # 1 page: width 260
                tiff_multi,        # 2 pages: widths 270, 271
                f"{pdf_b}:2-1",    # 2 pages reversed: widths 281, 280
            ],
            out_pdf,
            title="Combined Binder",
            author="Merger",
        )

        assert res.page_count == 9
        reader = PdfReader(str(out_pdf))
        assert len(reader.pages) == 9
        widths = [round(float(p.mediabox.width)) for p in reader.pages]
        assert widths == [201, 203, 204, 250, 260, 270, 271, 281, 280]
        assert reader.metadata is not None
        assert reader.metadata.title == "Combined Binder"


class TestSplitAndRotate:
    def test_split_burst_all_pages(self, tmp_path: Path) -> None:
        src = make_sample_pdf(tmp_path / "four.pdf", [(200.0, 300.0)] * 4)
        res = split_pdf(src, output_dir=tmp_path / "burst", prefix="part")

        assert len(res.output_paths) == 4
        assert res.page_counts == (1, 1, 1, 1)
        assert [p.name for p in res.output_paths] == [
            "part_page_001.pdf",
            "part_page_002.pdf",
            "part_page_003.pdf",
            "part_page_004.pdf",
        ]

    def test_split_every_n_pages(self, tmp_path: Path) -> None:
        src = make_sample_pdf(tmp_path / "five.pdf", [(200.0, 300.0)] * 5)
        res = split_pdf(src, output_dir=tmp_path / "chunks", every=2)

        assert res.page_counts == (2, 2, 1)
        assert [len(PdfReader(str(p)).pages) for p in res.output_paths] == [2, 2, 1]

    def test_split_extract_pages_into_single_pdf_or_separate_ranges(
        self,
        tmp_path: Path,
    ) -> None:
        src = make_sample_pdf(
            tmp_path / "six.pdf",
            [(100.0 + i * 10, 300.0) for i in range(6)],
        )

        single_out = tmp_path / "subset.pdf"
        res_single = split_pdf(src, output=single_out, pages="1-3,5")
        assert res_single.output_paths == (single_out,)
        assert res_single.page_counts == (4,)
        assert [round(float(p.mediabox.width)) for p in PdfReader(str(single_out)).pages] == [
            100,
            110,
            120,
            140,
        ]

        range_dir = tmp_path / "per_range"
        res_ranges = split_pdf(src, output_dir=range_dir, pages="1-3,5", per_range=True)
        assert len(res_ranges.output_paths) == 2
        assert res_ranges.page_counts == (3, 1)

    def test_rotate_selected_pages_and_in_place_overwrite(self, tmp_path: Path) -> None:
        src = make_sample_pdf(
            tmp_path / "rot.pdf",
            [(200.0, 400.0), (200.0, 400.0), (200.0, 400.0)],
        )
        res = rotate_pdf(src, src, 90, pages="1,3")
        assert res.rotated_pages == (1, 3)

        info = inspect_file(src)
        rotations = [p["rotation"] for p in info["pages"]]
        dims = [(p["width_pt"], p["height_pt"]) for p in info["pages"]]
        assert rotations == [90, 0, 90]
        assert dims == [(400.0, 200.0), (200.0, 400.0), (400.0, 200.0)]


class TestInspectInfo:
    def test_inspect_pdf_svg_and_raster_images(self, tmp_path: Path) -> None:
        pdf_path = make_sample_pdf(
            tmp_path / "doc.pdf",
            [(300.0, 500.0), (500.0, 300.0)],
            title="Inspection Doc",
            author="Inspector",
        )
        svg_path = make_svg(tmp_path / "logo.svg", width=320, height=160)
        png_path = make_raster_image(
            tmp_path / "alpha.png",
            fmt="PNG",
            size=(150, 90),
            mode="RGBA",
            color=(10, 80, 180, 128),
        )

        pdf_info = inspect_file(pdf_path)
        assert pdf_info["type"] == "pdf"
        assert pdf_info["page_count"] == 2
        assert pdf_info["metadata"]["title"] == "Inspection Doc"

        svg_info = inspect_file(svg_path)
        assert svg_info["type"] == "image"
        assert svg_info["format"] == "SVG"
        assert (svg_info["width"], svg_info["height"]) == pytest.approx((320.0, 160.0), abs=0.5)

        png_info = inspect_file(png_path)
        assert png_info["format"] == "PNG"
        assert png_info["mode"] == "RGBA"
        assert png_info["has_transparency"] is True


class TestInPlaceMergeRegression:
    def test_in_place_merge_preserves_target_pages_without_data_loss(
        self,
        tmp_path: Path,
    ) -> None:
        a_pdf = make_sample_pdf(tmp_path / "a.pdf", [(210.0, 300.0), (220.0, 300.0)])
        b_pdf = make_sample_pdf(tmp_path / "b.pdf", [(230.0, 300.0)])

        res = merge_documents([a_pdf, b_pdf], a_pdf)
        assert res.output_path == a_pdf
        assert res.page_count == 3

        reader = PdfReader(str(a_pdf))
        assert len(reader.pages) == 3
        assert [round(float(p.mediabox.width)) for p in reader.pages] == [210, 220, 230]
