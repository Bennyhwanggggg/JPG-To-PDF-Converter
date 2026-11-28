"""CLI integration tests, bounds validation tests, and corrupt/encrypted/bomb error tests."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

from PIL import Image
from pypdf import PdfReader
import pytest

from conftest import make_encrypted_pdf, make_raster_image, make_sample_pdf, make_svg
from imgpdf import (
    CliError,
    images_to_pdf,
    inspect_file,
    merge_documents,
    pdf_to_images,
    rotate_pdf,
    run_cli,
    split_pdf,
)


class TestCliSubcommandsEndToEnd:
    def test_cli_img2pdf_and_alias_images_to_pdf_plus_direct_shorthand(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        jpg = make_raster_image(tmp_path / "a.jpg", size=(200, 300))
        svg = make_svg(tmp_path / "b.svg", width=200, height=300)

        out1 = tmp_path / "subcmd.pdf"
        assert run_cli(["images-to-pdf", str(jpg), str(svg), "-o", str(out1)]) == 0
        assert len(PdfReader(str(out1)).pages) == 2

        # Direct main.py shorthand without explicit subcommand
        out2 = tmp_path / "shorthand.pdf"
        main_py = Path(__file__).resolve().parents[1] / "main.py"
        proc = subprocess.run(
            [sys.executable, "-B", str(main_py), str(jpg), str(svg), "-o", str(out2)],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, proc.stderr
        assert len(PdfReader(str(out2)).pages) == 2
        _ = capsys.readouterr()

    def test_cli_pdf2img_merge_split_rotate_and_info_json(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        p1 = make_sample_pdf(tmp_path / "p1.pdf", [(200.0, 300.0), (200.0, 300.0)])
        svg = make_svg(tmp_path / "icon.svg", width=180, height=120)
        png = make_raster_image(tmp_path / "pic.png", fmt="PNG", size=(180, 120))

        merged = tmp_path / "merged.pdf"
        assert run_cli(["merge", f"{p1}:1-2", str(svg), str(png), "-o", str(merged)]) == 0
        assert len(PdfReader(str(merged)).pages) == 4

        rot = tmp_path / "rotated.pdf"
        assert run_cli(["rotate", str(merged), "90", "--pages", "1,4", "-o", str(rot)]) == 0

        split_dir = tmp_path / "split_out"
        assert run_cli(["split", str(rot), "--every", "2", "--output-dir", str(split_dir)]) == 0
        assert len(list(split_dir.glob("*.pdf"))) == 2

        img_dir = tmp_path / "rendered_imgs"
        assert (
            run_cli(
                [
                    "pdf-to-images",
                    str(rot),
                    "--format",
                    "webp",
                    "--dpi",
                    "100",
                    "--pages",
                    "1-2",
                    "--output-dir",
                    str(img_dir),
                ]
            )
            == 0
        )
        assert len(list(img_dir.glob("*.webp"))) == 2
        _ = capsys.readouterr()

        # Verify `info --json` on .svg and .pdf
        assert run_cli(["info", str(svg), "--json"]) == 0
        svg_payload = json.loads(capsys.readouterr().out)
        assert svg_payload["format"] == "SVG"
        assert svg_payload["width"] == pytest.approx(180.0, abs=0.5)

        assert run_cli(["info", str(rot), "--json"]) == 0
        pdf_payload = json.loads(capsys.readouterr().out)
        assert pdf_payload["page_count"] == 4


class TestBoundsValidation:
    @pytest.mark.parametrize("bad_dpi", ["0", "-72", "5000"])
    def test_invalid_dpi_rejected_cleanly(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
        bad_dpi: str,
    ) -> None:
        jpg = make_raster_image(tmp_path / "ok.jpg")
        pdf = make_sample_pdf(tmp_path / "ok.pdf", [(200.0, 200.0)])

        for argv in [
            ["img2pdf", str(jpg), "-o", str(tmp_path / "x.pdf"), "--dpi", bad_dpi],
            ["pdf2img", str(pdf), "-o", str(tmp_path / "imgs"), "--dpi", bad_dpi],
            ["merge", str(jpg), "-o", str(tmp_path / "m.pdf"), "--dpi", bad_dpi],
        ]:
            rc = run_cli(argv)
            captured = capsys.readouterr()
            assert rc == 1
            assert "error:" in captured.err
            assert "Traceback" not in captured.err

    @pytest.mark.parametrize("bad_quality", ["0", "101", "-10"])
    def test_invalid_quality_rejected_cleanly(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
        bad_quality: str,
    ) -> None:
        jpg = make_raster_image(tmp_path / "ok.jpg")
        pdf = make_sample_pdf(tmp_path / "ok.pdf", [(200.0, 200.0)])

        for argv in [
            ["img2pdf", str(jpg), "-o", str(tmp_path / "x.pdf"), "--quality", bad_quality],
            ["pdf2img", str(pdf), "-o", str(tmp_path / "imgs"), "--quality", bad_quality],
        ]:
            rc = run_cli(argv)
            captured = capsys.readouterr()
            assert rc == 1
            assert "error:" in captured.err
            assert "Traceback" not in captured.err

    @pytest.mark.parametrize("bad_margin", ["-5mm", "-1", "-0.5in", "bogus"])
    def test_negative_or_malformed_margin_rejected_cleanly(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
        bad_margin: str,
    ) -> None:
        jpg = make_raster_image(tmp_path / "ok.jpg")
        rc = run_cli(["img2pdf", str(jpg), "-o", str(tmp_path / "x.pdf"), "--margin", bad_margin])
        captured = capsys.readouterr()
        assert rc == 1
        assert "error:" in captured.err
        assert "Traceback" not in captured.err


class TestCorruptEncryptedAndBombHandling:
    def test_corrupt_image_svg_and_pdf_raise_cli_error_without_traceback(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        bad_jpg = tmp_path / "corrupt.jpg"
        bad_jpg.write_bytes(b"\xff\xd8\xff\xe0truncated_garbage")

        bad_svg = tmp_path / "corrupt.svg"
        bad_svg.write_text("not xml at all <<<", encoding="utf-8")

        bad_pdf = tmp_path / "corrupt.pdf"
        bad_pdf.write_bytes(b"%PDF-1.7\ngarbage_not_a_pdf_xref")

        with pytest.raises(CliError):
            images_to_pdf([bad_jpg], tmp_path / "out.pdf")
        with pytest.raises(CliError):
            images_to_pdf([bad_svg], tmp_path / "out.pdf")
        with pytest.raises(CliError):
            pdf_to_images(bad_pdf, tmp_path / "imgs")
        with pytest.raises(CliError):
            merge_documents([bad_pdf], tmp_path / "m.pdf")
        with pytest.raises(CliError):
            split_pdf(bad_pdf, output_dir=tmp_path / "s")
        with pytest.raises(CliError):
            rotate_pdf(bad_pdf, tmp_path / "r.pdf", 90)
        with pytest.raises(CliError):
            inspect_file(bad_pdf)
        with pytest.raises(CliError):
            inspect_file(bad_jpg)
        with pytest.raises(CliError):
            inspect_file(bad_svg)

        # Subprocess verification that zero Python tracebacks leak on stderr
        main_py = Path(__file__).resolve().parents[1] / "main.py"
        for argv in [
            ["img2pdf", str(bad_jpg), "-o", str(tmp_path / "o.pdf")],
            ["img2pdf", str(bad_svg), "-o", str(tmp_path / "o.pdf")],
            ["pdf2img", str(bad_pdf), "-o", str(tmp_path / "imgs")],
            ["merge", str(bad_pdf), "-o", str(tmp_path / "m.pdf")],
            ["split", str(bad_pdf), "-o", str(tmp_path / "s")],
            ["rotate", str(bad_pdf), "90", "-o", str(tmp_path / "r.pdf")],
            ["info", str(bad_pdf)],
            ["info", str(bad_jpg)],
        ]:
            proc = subprocess.run(
                [sys.executable, "-B", str(main_py), *argv],
                capture_output=True,
                text=True,
                check=False,
            )
            assert proc.returncode == 1
            assert proc.stderr.startswith("error:")
            assert "Traceback" not in proc.stderr
        _ = capsys.readouterr()

    def test_encrypted_password_protected_pdf_exits_cleanly_across_all_commands(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        enc_pdf = make_encrypted_pdf(tmp_path / "locked.pdf", password="topsecret")

        with pytest.raises(CliError, match="encrypted|password"):
            pdf_to_images(enc_pdf, tmp_path / "imgs")
        with pytest.raises(CliError, match="encrypted|password"):
            merge_documents([enc_pdf], tmp_path / "merged.pdf")
        with pytest.raises(CliError, match="encrypted|password"):
            split_pdf(enc_pdf, output_dir=tmp_path / "split")
        with pytest.raises(CliError, match="encrypted|password"):
            rotate_pdf(enc_pdf, tmp_path / "rot.pdf", 90)
        with pytest.raises(CliError, match="encrypted|password"):
            inspect_file(enc_pdf)

        for argv in [
            ["pdf2img", str(enc_pdf), "-o", str(tmp_path / "imgs")],
            ["merge", str(enc_pdf), "-o", str(tmp_path / "m.pdf")],
            ["split", str(enc_pdf), "-o", str(tmp_path / "s")],
            ["rotate", str(enc_pdf), "90", "-o", str(tmp_path / "r.pdf")],
            ["info", str(enc_pdf)],
        ]:
            rc = run_cli(argv)
            captured = capsys.readouterr()
            assert rc == 1
            assert "error:" in captured.err
            assert "Traceback" not in captured.err

    def test_decompression_bomb_caught_as_cli_error(
        self,
        tmp_path: Path,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        bomb_png = make_raster_image(tmp_path / "large.png", fmt="PNG", size=(200, 200))
        monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 1000)

        with pytest.raises(CliError):
            images_to_pdf([bomb_png], tmp_path / "bomb.pdf")
        with pytest.raises(CliError):
            inspect_file(bomb_png)
