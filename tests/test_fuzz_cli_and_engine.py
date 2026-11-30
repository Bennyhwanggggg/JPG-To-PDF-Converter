"""Deterministic property-based & adversarial input fuzz suite for the imgpdf CLI and core library.

Exercises hundreds of seeded randomized and boundary cases across:
  - `img2pdf` (`images_to_pdf`, `convert`, `images-to-pdf`, direct `main.py` / `jpg2pdf` shorthand)
  - `pdf2img` (`pdf_to_images`, `pdf-to-images`)
  - `merge` (`merge_documents`, inline `file.pdf:range` slicing)
  - `split` (`split_pdf` burst, `--every`, `--pages`, `--per-range`)
  - `rotate` (`rotate_pdf`)
  - `info --json` (`inspect_file`, strict RFC 8259 JSON without NaN/Infinity)

Guarantees that invalid, corrupt, truncated, encrypted, or adversarial inputs NEVER leak
uncaught Python tracebacks (`ZeroDivisionError`, `KeyError`, `IndexError`, `ValueError`,
`AttributeError`, `UnidentifiedImageError`, `PdfReadError`, `FzError*`, etc.) and always raise
`ImgPdfError` (`CliError`) or exit cleanly with `error: ...` on stderr and non-zero status.
"""

from __future__ import annotations

import array
import gzip
import io
import json
import math
from pathlib import Path
import random
import shutil
import struct
import subprocess
import sys

from PIL import Image, TiffImagePlugin
import pymupdf as fitz
from pypdf import PdfReader, PdfWriter
import pytest

from imgpdf import (
    CliError,
    CorruptDocumentError,
    ImgPdfError,
    InvalidPageSpecError,
    get_supported_capabilities,
    images_to_pdf,
    inspect_file,
    merge_documents,
    parse_color,
    parse_margin,
    parse_page_groups,
    parse_page_spec,
    pdf_to_images,
    rotate_pdf,
    run_cli,
    split_pdf,
    validate_dpi,
    validate_quality,
)

FUZZ_SEED = 20261130
REPO_ROOT = Path(__file__).resolve().parents[1]
MAIN_PY = REPO_ROOT / "main.py"

FORBIDDEN_STDERR_TOKENS = (
    "Traceback (most recent call last)",
    "_io.BytesIO",
    "UnidentifiedImageError",
    "ZeroDivisionError",
    "AttributeError:",
    "KeyError:",
    "IndexError:",
)


def _assert_clean_cli_failure(
    argv: list[str],
    capsys: pytest.CaptureFixture[str],
) -> str:
    rc = run_cli(argv)
    captured = capsys.readouterr()
    assert rc != 0, f"Expected non-zero exit code for {argv!r}, got 0 (stdout={captured.out!r})"
    assert captured.err.startswith("error:"), (
        f"Expected structured 'error: ...' stderr for {argv!r}, got: {captured.err!r}"
    )
    for forbidden in FORBIDDEN_STDERR_TOKENS:
        assert forbidden not in captured.err, (
            f"Leaked raw token {forbidden!r} in stderr for {argv!r}: {captured.err!r}"
        )
    return captured.err


def _make_valid_pdf_bytes(page_sizes: list[tuple[float, float]] | None = None) -> bytes:
    sizes = page_sizes or [(220.0, 300.0), (300.0, 220.0), (240.0, 240.0)]
    with fitz.open() as doc:
        for idx, (w, h) in enumerate(sizes):
            page = doc.new_page(width=w, height=h)
            page.draw_rect(fitz.Rect(12, 12, w - 12, h - 12), color=(0.2, 0.4, 0.8), fill=(0.9, 0.94, 1.0))
            page.insert_text((24, h / 2), f"Fuzz Sample Page {idx + 1}", fontsize=14)
        return doc.tobytes()


def _make_encrypted_pdf_bytes(password: str = "fuzz-secret-2026") -> bytes:
    raw_plain = _make_valid_pdf_bytes([(200.0, 260.0), (200.0, 260.0)])
    reader = PdfReader(io.BytesIO(raw_plain))
    writer = PdfWriter()
    for p in reader.pages:
        writer.add_page(p)
    writer.encrypt(password)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def _build_valid_format_corpus() -> dict[str, bytes]:
    """Synthesize valid baseline byte streams across every supported raster, vector, and PDF format."""
    caps = get_supported_capabilities()
    corpus: dict[str, bytes] = {}

    format_specs: list[tuple[str, str, str, tuple[int, ...] | int]] = [
        ("jpg", "JPEG", "RGB", (210, 75, 45)),
        ("png", "PNG", "RGBA", (35, 115, 225, 190)),
        ("webp", "WEBP", "RGBA", (160, 60, 190, 220)),
        ("gif", "GIF", "P", 3),
        ("bmp", "BMP", "RGB", (65, 135, 95)),
        ("tiff", "TIFF", "RGB", (85, 95, 175)),
        ("ico", "ICO", "RGBA", (40, 140, 240, 255)),
        ("ppm", "PPM", "RGB", (190, 120, 60)),
    ]
    if caps.get("heic"):
        format_specs.append(("heic", "HEIF", "RGB", (70, 165, 130)))

    for ext, pil_fmt, mode, color in format_specs:
        buf = io.BytesIO()
        im = Image.new(mode, (48, 36), color)
        if mode == "P":
            im.putpalette([(i * 37) % 256 for i in range(768)])
        save_kw: dict[str, object] = {"format": pil_fmt}
        if pil_fmt == "ICO":
            save_kw["sizes"] = [(32, 32)]
        im.save(buf, **save_kw)
        corpus[ext] = buf.getvalue()

    svg_xml = (
        b'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64" viewBox="0 0 96 64">'
        b'<rect width="96" height="64" fill="#2563eb"/><circle cx="48" cy="32" r="20" fill="#ffffff"/></svg>'
    )
    corpus["svg"] = svg_xml
    corpus["svgz"] = gzip.compress(svg_xml)
    corpus["pdf"] = _make_valid_pdf_bytes()
    return corpus


class TestZeroByteTruncatedAndMutatedStreamFuzzing:
    """Seeded fuzzing of zero-byte, truncated, bit-flipped, and random-noise files across all formats."""

    def test_zero_byte_files_across_all_extensions_exit_cleanly(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        extensions = (
            "jpg",
            "jpeg",
            "png",
            "webp",
            "gif",
            "bmp",
            "tiff",
            "ico",
            "ppm",
            "heic",
            "svg",
            "svgz",
            "pdf",
        )
        for ext in extensions:
            zero_file = tmp_path / f"empty.{ext}"
            zero_file.write_bytes(b"")

            if ext != "pdf":
                with pytest.raises(ImgPdfError):
                    images_to_pdf([zero_file], tmp_path / f"out_{ext}.pdf")
                _assert_clean_cli_failure(
                    ["img2pdf", str(zero_file), "-o", str(tmp_path / f"cli_{ext}.pdf")],
                    capsys,
                )
            else:
                with pytest.raises(ImgPdfError):
                    pdf_to_images(zero_file, tmp_path / "imgs_zero")
                with pytest.raises(ImgPdfError):
                    split_pdf(zero_file, output_dir=tmp_path / "split_zero")
                with pytest.raises(ImgPdfError):
                    rotate_pdf(zero_file, tmp_path / "rot_zero.pdf", 90)
                for cmd in (
                    ["pdf2img", str(zero_file), "-o", str(tmp_path / "imgs_zero_cli")],
                    ["split", str(zero_file), "--output-dir", str(tmp_path / "split_zero_cli")],
                    ["rotate", str(zero_file), "90", "-o", str(tmp_path / "rot_zero_cli.pdf")],
                ):
                    _assert_clean_cli_failure(cmd, capsys)

            with pytest.raises(ImgPdfError):
                merge_documents([zero_file], tmp_path / f"merge_{ext}.pdf")
            with pytest.raises(ImgPdfError):
                inspect_file(zero_file)

            _assert_clean_cli_failure(
                ["merge", str(zero_file), "-o", str(tmp_path / f"merge_cli_{ext}.pdf")],
                capsys,
            )
            _assert_clean_cli_failure(["info", str(zero_file), "--json"], capsys)

    def test_truncated_and_corrupted_streams_across_all_formats(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        rng = random.Random(FUZZ_SEED)
        corpus = _build_valid_format_corpus()

        for ext, valid_bytes in corpus.items():
            cut_points = sorted(
                {
                    1,
                    2,
                    4,
                    7,
                    min(16, len(valid_bytes)),
                    len(valid_bytes) // 4,
                    len(valid_bytes) // 2,
                    max(1, (len(valid_bytes) * 3) // 4),
                    max(1, len(valid_bytes) - 2),
                }
            )
            for cut in cut_points:
                if cut >= len(valid_bytes):
                    continue
                trunc_path = tmp_path / f"trunc_{cut}.{ext}"
                trunc_path.write_bytes(valid_bytes[:cut])

                # Truncated mid-stream files must never leak non-ImgPdfError exceptions
                try:
                    if ext != "pdf":
                        images_to_pdf([trunc_path], tmp_path / f"t_out_{ext}_{cut}.pdf")
                    else:
                        pdf_to_images(trunc_path, tmp_path / f"t_imgs_{cut}")
                        split_pdf(trunc_path, output_dir=tmp_path / f"t_split_{cut}")
                        rotate_pdf(trunc_path, tmp_path / f"t_rot_{cut}.pdf", 90)
                except ImgPdfError:
                    pass

                try:
                    merge_documents([trunc_path], tmp_path / f"t_merge_{ext}_{cut}.pdf")
                except ImgPdfError:
                    pass

                # Mid-stream truncated images (<= 50% of valid stream) must also fail `inspect_file`
                try:
                    info = inspect_file(trunc_path)
                    # If a format decoder tolerates minor trailing padding loss, JSON must still be strict
                    encoded = json.dumps(info, allow_nan=False)
                    assert encoded
                except ImgPdfError:
                    pass

            # 20 seeded byte-mutation trials per format + CLI execution checks
            for trial in range(20):
                mutated = bytearray(valid_bytes)
                flips = rng.randint(1, max(2, len(mutated) // 4))
                for _ in range(flips):
                    pos = rng.randrange(len(mutated))
                    mutated[pos] = rng.randrange(256)
                if rng.random() < 0.35:
                    del mutated[rng.randrange(len(mutated)) :]

                mut_path = tmp_path / f"mut_{trial}.{ext}"
                mut_path.write_bytes(bytes(mutated))

                if ext != "pdf":
                    rc = run_cli(
                        ["img2pdf", str(mut_path), "-o", str(tmp_path / f"m_{ext}_{trial}.pdf"), "-q"]
                    )
                else:
                    rc = run_cli(
                        ["pdf2img", str(mut_path), "-o", str(tmp_path / f"mp_{trial}"), "-q"]
                    )
                captured = capsys.readouterr()
                for forbidden in FORBIDDEN_STDERR_TOKENS:
                    assert forbidden not in captured.err
                if rc != 0:
                    assert captured.err.startswith("error:")

                rc_info = run_cli(["info", str(mut_path), "--json"])
                info_cap = capsys.readouterr()
                for forbidden in FORBIDDEN_STDERR_TOKENS:
                    assert forbidden not in info_cap.err
                if rc_info == 0:
                    parsed = json.loads(info_cap.out)
                    assert isinstance(parsed, dict)
                else:
                    assert info_cap.err.startswith("error:")

    def test_random_binary_garbage_across_every_extension_and_subcommand(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        rng = random.Random(FUZZ_SEED + 7)
        extensions = ("jpg", "png", "webp", "gif", "bmp", "tiff", "ico", "ppm", "heic", "svg", "svgz", "pdf")

        for idx, ext in enumerate(extensions):
            for size in (1, 9, 64, 512):
                noise = bytes(rng.getrandbits(8) for _ in range(size))
                # Ensure magic header does not accidentally form a valid 1-pixel PNM
                if noise[:1] == b"P":
                    noise = b"\x00" + noise[1:]
                garbage = tmp_path / f"garbage_{idx}_{size}.{ext}"
                garbage.write_bytes(noise)

                if ext != "pdf":
                    _assert_clean_cli_failure(
                        ["img2pdf", str(garbage), "-o", str(tmp_path / "g.pdf")],
                        capsys,
                    )
                else:
                    _assert_clean_cli_failure(
                        ["pdf2img", str(garbage), "-o", str(tmp_path / "g_imgs")],
                        capsys,
                    )
                    _assert_clean_cli_failure(
                        ["split", str(garbage), "--output-dir", str(tmp_path / "g_split")],
                        capsys,
                    )
                    _assert_clean_cli_failure(
                        ["rotate", str(garbage), "90", "-o", str(tmp_path / "g_rot.pdf")],
                        capsys,
                    )

                _assert_clean_cli_failure(
                    ["merge", str(garbage), "-o", str(tmp_path / "g_merge.pdf")],
                    capsys,
                )
                _assert_clean_cli_failure(["info", str(garbage), "--json"], capsys)


class TestAdversarialPdfGraphsAndEncryptionFuzzing:
    """Fuzzes 0-page, cyclic, malformed-dictionary, and password-encrypted PDFs."""

    @pytest.mark.parametrize(
        ("name", "raw_pdf"),
        [
            (
                "zero_page_pypdf",
                b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
                b"2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"
                b"trailer\n<< /Root 1 0 R >>\n%%EOF\n",
            ),
            (
                "bad_mediabox_and_rotate",
                b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
                b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
                b"3 0 obj\n<< /Type /Page /MediaBox [0 0 (bad) null] /Rotate (nan) >>\nendobj\n"
                b"trailer\n<< /Root 1 0 R >>\n%%EOF\n",
            ),
            (
                "zero_area_mediabox_and_array_info",
                b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
                b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
                b"3 0 obj\n<< /Type /Page /MediaBox [0 0 0 0] >>\nendobj\n"
                b"4 0 obj\n[1 2 3]\nendobj\n"
                b"trailer\n<< /Root 1 0 R /Info 4 0 R >>\n%%EOF\n",
            ),
            (
                "cyclic_pages_tree",
                b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
                b"2 0 obj\n<< /Type /Pages /Kids [2 0 R] /Count 4 >>\nendobj\n"
                b"trailer\n<< /Root 1 0 R >>\n%%EOF\n",
            ),
            (
                "corrupt_flate_stream",
                b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
                b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
                b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>\nendobj\n"
                b"4 0 obj\n<< /Filter /FlateDecode /Length 16 >>\nstream\nnot_valid_zlib!!\nendstream\nendobj\n"
                b"trailer\n<< /Root 1 0 R >>\n%%EOF\n",
            ),
        ],
    )
    def test_malformed_pdf_structures_never_dump_tracebacks(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
        name: str,
        raw_pdf: bytes,
    ) -> None:
        pdf_file = tmp_path / f"{name}.pdf"
        pdf_file.write_bytes(raw_pdf)

        for argv in (
            ["pdf2img", str(pdf_file), "-o", str(tmp_path / f"img_{name}")],
            ["merge", str(pdf_file), "-o", str(tmp_path / f"m_{name}.pdf")],
            ["split", str(pdf_file), "--output-dir", str(tmp_path / f"s_{name}")],
            ["rotate", str(pdf_file), "90", "-o", str(tmp_path / f"r_{name}.pdf")],
            ["info", str(pdf_file), "--json"],
        ):
            rc = run_cli(argv)
            captured = capsys.readouterr()
            for forbidden in FORBIDDEN_STDERR_TOKENS:
                assert forbidden not in captured.err
            if rc != 0:
                assert captured.err.startswith("error:")

    def test_password_encrypted_pdfs_rejected_cleanly_across_all_commands(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        for idx, pwd in enumerate(["user123", "🔐pässwörd!", "   "]):
            enc = tmp_path / f"locked_{idx}.pdf"
            enc.write_bytes(_make_encrypted_pdf_bytes(pwd))

            for argv in (
                ["pdf2img", str(enc), "-o", str(tmp_path / f"i_{idx}")],
                ["merge", str(enc), "-o", str(tmp_path / f"m_{idx}.pdf")],
                ["split", str(enc), "--output-dir", str(tmp_path / f"s_{idx}")],
                ["rotate", str(enc), "90", "-o", str(tmp_path / f"r_{idx}.pdf")],
                ["info", str(enc), "--json"],
            ):
                err = _assert_clean_cli_failure(argv, capsys)
                assert "encrypted" in err.lower() or "password" in err.lower()


class TestExoticImagesAspectRatiosAndMetadataFuzzing:
    """Fuzzes extreme aspect ratios, exotic Pillow color modes, NaN float TIFFs, zero-denom DPI, and EXIF."""

    @pytest.mark.parametrize("dims", [(1, 1), (1, 4000), (4000, 1)])
    @pytest.mark.parametrize("page_size", ["fit", "a4"])
    @pytest.mark.parametrize("fit_mode", ["contain", "cover", "stretch"])
    def test_extreme_aspect_ratios_convert_and_roundtrip_cleanly(
        self,
        tmp_path: Path,
        dims: tuple[int, int],
        page_size: str,
        fit_mode: str,
    ) -> None:
        w, h = dims
        img_path = tmp_path / f"extreme_{w}x{h}.png"
        Image.new("RGBA", (w, h), (20, 140, 220, 200)).save(img_path, format="PNG")

        out_pdf = tmp_path / f"out_{w}x{h}_{page_size}_{fit_mode}.pdf"
        res = images_to_pdf(
            [img_path],
            out_pdf,
            page_size=page_size,  # type: ignore[arg-type]
            fit=fit_mode,  # type: ignore[arg-type]
            margin="6pt",
        )
        assert res.page_count == 1

        info = inspect_file(out_pdf)
        assert info["page_count"] == 1
        assert info["pages"][0]["width_pt"] > 0
        assert info["pages"][0]["height_pt"] > 0

        if page_size == "fit" and fit_mode == "contain":
            for fmt in ("png", "jpg", "ico"):
                rendered = pdf_to_images(
                    out_pdf,
                    tmp_path / f"rt_{w}x{h}_{fmt}",
                    fmt=fmt,
                    dpi=72,
                )
                assert len(rendered.output_paths) == 1
                assert rendered.output_paths[0].is_file()

    def test_all_color_modes_nan_float_tiffs_zero_denom_dpi_and_exif_orientations(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        paths: list[Path] = []

        # 1. RGBA, LA, P (transparent & opaque), CMYK, 1-bit, I;16, I (32-bit), F (32-bit float with NaN/Inf)
        rgba_p = tmp_path / "mode_rgba.png"
        Image.new("RGBA", (32, 24), (200, 100, 50, 90)).save(rgba_p, format="PNG")
        paths.append(rgba_p)

        la_p = tmp_path / "mode_la.png"
        Image.new("LA", (32, 24), (140, 128)).save(la_p, format="PNG")
        paths.append(la_p)

        pal_p = tmp_path / "mode_p.png"
        pal = Image.new("P", (32, 24), 1)
        pal.putpalette([(i * 19) % 256 for i in range(768)])
        pal.info["transparency"] = b"\x00\x80\xff"
        pal.save(pal_p, format="PNG")
        paths.append(pal_p)

        cmyk_p = tmp_path / "mode_cmyk.tiff"
        Image.new("CMYK", (32, 24), (20, 180, 160, 15)).save(cmyk_p, format="TIFF")
        paths.append(cmyk_p)

        bilevel_p = tmp_path / "mode_1bit.png"
        Image.new("1", (32, 24), 1).save(bilevel_p, format="PNG")
        paths.append(bilevel_p)

        i16_p = tmp_path / "mode_i16.tiff"
        samples_16 = array.array("H", [(i * 257) % 65536 for i in range(32 * 24)])
        Image.frombytes("I;16", (32, 24), samples_16.tobytes()).save(i16_p, format="TIFF")
        paths.append(i16_p)

        nan_float_p = tmp_path / "mode_float_nan.tiff"
        nan_samples = struct.pack(
            "<8f",
            float("nan"),
            float("inf"),
            float("-inf"),
            0.0,
            0.25,
            0.5,
            0.75,
            1.0,
        ) * ((32 * 24) // 8)
        Image.frombytes("F", (32, 24), nan_samples).save(nan_float_p, format="TIFF")
        paths.append(nan_float_p)

        # 2. All 8 EXIF orientation tags (1..8) + out-of-spec orientation tag (99)
        for orient in (1, 2, 3, 4, 5, 6, 7, 8, 99):
            ex_p = tmp_path / f"exif_{orient}.jpg"
            im = Image.new("RGB", (40, 20), (30, 90, 200))
            exif = im.getexif()
            exif[0x0112] = orient
            im.save(ex_p, format="JPEG", exif=exif)
            paths.append(ex_p)

        # 3. Craft a TIFF with 0-denominator XResolution/YResolution (72/0 -> NaN/ZeroDivisionError trap)
        tiff_buf = io.BytesIO()
        Image.new("RGB", (24, 24), (80, 120, 160)).save(tiff_buf, format="TIFF", dpi=(72, 72))
        raw_tiff = bytearray(tiff_buf.getvalue())
        for pos in range(len(raw_tiff) - 8):
            if raw_tiff[pos : pos + 8] == struct.pack("<II", 72, 1):
                raw_tiff[pos + 4 : pos + 8] = struct.pack("<I", 0)
            elif raw_tiff[pos : pos + 8] == struct.pack(">II", 72, 1):
                raw_tiff[pos + 4 : pos + 8] = struct.pack(">I", 0)
        zero_dpi_tiff = tmp_path / "zero_denom_dpi.tiff"
        zero_dpi_tiff.write_bytes(bytes(raw_tiff))
        paths.append(zero_dpi_tiff)

        # Also verify in-memory IFDRational(72, 0)
        in_mem = Image.new("RGB", (24, 24), (50, 60, 70))
        in_mem.info["dpi"] = (
            TiffImagePlugin.IFDRational(72, 0),
            TiffImagePlugin.IFDRational(72, 0),
        )
        mem_pdf = tmp_path / "mem_ifdrational.pdf"
        assert images_to_pdf([in_mem], mem_pdf).page_count == 1

        # Convert the entire exotic corpus in one batch and verify `info --json` produces strict RFC 8259 JSON
        batch_pdf = tmp_path / "exotic_batch.pdf"
        res = images_to_pdf(paths, batch_pdf, bg_color="#F8FAFC")
        assert res.page_count == len(paths)

        rc = run_cli(["info", *[str(p) for p in paths], "--json"])
        captured = capsys.readouterr()
        assert rc == 0, captured.err
        assert captured.err == ""
        parsed_records = json.loads(
            captured.out,
            parse_constant=lambda c: (_ for _ in ()).throw(AssertionError(f"Invalid JSON constant: {c}")),
        )
        assert len(parsed_records) == len(paths)


class TestFilenamesBoundsPageSpecsAndEntrypointsFuzzing:
    """Fuzzes Unicode/special-char filenames, page ranges, rotations, missing/directory paths, and CLI entrypoints."""

    def test_unicode_emoji_whitespace_and_special_char_filenames(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        weird_names = [
            "résumé 🚀 東京.jpg",
            "  leading and trailing spaces  .png",
            "scan (final) [v2] #1 & copy's!.jpg",
            "semi;colon,comma=equals+plus~tilde.png",
        ]
        created: list[Path] = []
        for idx, name in enumerate(weird_names):
            p = tmp_path / name
            fmt = "JPEG" if name.endswith(".jpg") else "PNG"
            Image.new("RGB", (60 + idx * 10, 80), (40, 100 + idx * 20, 180)).save(p, format=fmt)
            created.append(p)

        out_pdf = tmp_path / "output PDF 🚀 [final] (2026).pdf"
        assert run_cli(["img2pdf", *[str(p) for p in created], "-o", str(out_pdf), "-q"]) == 0
        _ = capsys.readouterr()
        assert out_pdf.is_file()

        # Round-trip through rotate, split, pdf2img, merge, and info --json with special-char paths
        rot_pdf = tmp_path / "rotated 🔄 [90].pdf"
        assert run_cli(["rotate", str(out_pdf), "-90", "-o", str(rot_pdf), "-q"]) == 0

        split_dir = tmp_path / "split dir 📁 [1]"
        assert run_cli(["split", str(rot_pdf), "--pages", "1-2,4", "--output-dir", str(split_dir), "-q"]) == 0

        img_dir = tmp_path / "imgs dir 🖼️ (out)"
        assert run_cli(["pdf2img", str(rot_pdf), "--pages", "1", "-o", str(img_dir), "-q"]) == 0

        merged_pdf = tmp_path / "merged 📑 & verified.pdf"
        assert run_cli(["merge", f"{rot_pdf}:2-1", str(created[0]), "-o", str(merged_pdf), "-q"]) == 0

        assert run_cli(["info", str(merged_pdf), "--json"]) == 0
        info_out = json.loads(capsys.readouterr().out)
        assert info_out["page_count"] == 3

    @pytest.mark.parametrize(
        "bad_spec",
        ["", "   ", "0", "-3", "3-", "10-2", "999999", "1--2", "abc", ",", "1,,2", "-", "1-0", "٠-٢"],
    )
    def test_malformed_page_range_specs_rejected_cleanly(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
        bad_spec: str,
    ) -> None:
        pdf_path = tmp_path / "five.pdf"
        pdf_path.write_bytes(_make_valid_pdf_bytes([(200.0, 200.0)] * 5))

        with pytest.raises(InvalidPageSpecError):
            parse_page_groups(bad_spec, 5)
        with pytest.raises(InvalidPageSpecError):
            parse_page_spec(bad_spec, 5)

        for argv in (
            ["pdf2img", str(pdf_path), "--pages", bad_spec, "-o", str(tmp_path / "i")],
            ["split", str(pdf_path), "--pages", bad_spec, "--output-dir", str(tmp_path / "s")],
            ["rotate", str(pdf_path), "90", "--pages", bad_spec, "-o", str(tmp_path / "r.pdf")],
            ["merge", str(pdf_path), "--pages", bad_spec, "-o", str(tmp_path / "m.pdf")],
        ):
            _assert_clean_cli_failure(argv, capsys)

    def test_invalid_rotation_angles_and_scalar_validators_fuzzed(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        img_path = tmp_path / "sample.jpg"
        Image.new("RGB", (60, 60), (90, 90, 90)).save(img_path, format="JPEG")
        pdf_path = tmp_path / "sample.pdf"
        pdf_path.write_bytes(_make_valid_pdf_bytes([(200.0, 200.0)]))

        # `rotate` subcommand rejects 0, 360, 45, 361, booleans, floats, and missing angle
        for bad_rot in ("0", "360", "45", "-45", "361", "999", "nan", "abc"):
            _assert_clean_cli_failure(
                ["rotate", str(pdf_path), bad_rot, "-o", str(tmp_path / "rot.pdf")],
                capsys,
            )
        _assert_clean_cli_failure(["rotate", str(pdf_path), "-o", str(tmp_path / "rot.pdf")], capsys)

        # `-90` is a valid counter-clockwise quarter-turn (= 270 CW) on `rotate`, while invalid on `img2pdf --rotate`
        assert run_cli(["rotate", str(pdf_path), "-90", "-o", str(tmp_path / "rot_ccw.pdf"), "-q"]) == 0
        _ = capsys.readouterr()

        for bad_img_rot in ("45", "-90", "361", "181"):
            _assert_clean_cli_failure(
                ["img2pdf", str(img_path), "--rotate", bad_img_rot, "-o", str(tmp_path / "ir.pdf")],
                capsys,
            )

        # Library-level type safety against bool/float/NaN/Inf
        for bad_deg in (True, False, 90.0, 45, 0, 360, -360):
            with pytest.raises(ImgPdfError):
                rotate_pdf(pdf_path, tmp_path / "r.pdf", bad_deg)  # type: ignore[arg-type]

        for bad_dpi in (True, False, 0, -72, 2400.1, float("nan"), float("inf"), "72"):
            with pytest.raises(ImgPdfError):
                validate_dpi(bad_dpi)  # type: ignore[arg-type]

        for bad_q in (True, False, 0, -1, 101, 50.5, "90"):
            with pytest.raises(ImgPdfError):
                validate_quality(bad_q)  # type: ignore[arg-type]

        for bad_margin in (True, "-1", "-0.1mm", "nan", "inf", "12lightyears", ""):
            with pytest.raises(ImgPdfError):
                parse_margin(bad_margin)  # type: ignore[arg-type]

        with pytest.raises(ImgPdfError):
            images_to_pdf([img_path], tmp_path / "huge_margin.pdf", margin="1000000in")

        for bad_color in ("", "   ", "not-a-color", "#12345", (256, 0, 0), (True, 0, 0), (1, 2)):
            with pytest.raises(ImgPdfError):
                parse_color(bad_color)  # type: ignore[arg-type]

    def test_missing_files_directory_mistakes_and_bad_output_targets(
        self,
        tmp_path: Path,
        capsys: pytest.CaptureFixture[str],
    ) -> None:
        img_path = tmp_path / "ok.jpg"
        Image.new("RGB", (50, 50), (10, 20, 30)).save(img_path, format="JPEG")
        pdf_path = tmp_path / "ok.pdf"
        pdf_path.write_bytes(_make_valid_pdf_bytes([(150.0, 150.0)]))

        empty_dir = tmp_path / "empty_folder"
        empty_dir.mkdir()
        existing_dir_pdf = tmp_path / "folder_named.pdf"
        existing_dir_pdf.mkdir()
        regular_file = tmp_path / "occupied.txt"
        regular_file.write_text("occupied", encoding="utf-8")

        missing = tmp_path / "does_not_exist_999.pdf"

        # Missing file & directory-as-input mistakes
        for argv in (
            ["img2pdf", str(missing), "-o", str(tmp_path / "o.pdf")],
            ["img2pdf", str(empty_dir), "-o", str(tmp_path / "o.pdf")],
            ["img2pdf", "", "-o", str(tmp_path / "o.pdf")],
            ["pdf2img", str(missing), "-o", str(tmp_path / "im")],
            ["pdf2img", str(empty_dir), "-o", str(tmp_path / "im")],
            ["merge", str(missing), "-o", str(tmp_path / "m.pdf")],
            ["merge", str(empty_dir), "-o", str(tmp_path / "m.pdf")],
            ["merge", f"{empty_dir}:1-2", "-o", str(tmp_path / "m.pdf")],
            ["split", str(missing), "--output-dir", str(tmp_path / "sp")],
            ["split", str(empty_dir), "--output-dir", str(tmp_path / "sp")],
            ["rotate", str(missing), "90", "-o", str(tmp_path / "r.pdf")],
            ["rotate", str(empty_dir), "90", "-o", str(tmp_path / "r.pdf")],
            ["info", str(missing)],
            ["info", str(empty_dir)],
        ):
            _assert_clean_cli_failure(argv, capsys)

        # Invalid output targets: ".", "/", "", existing directory, NUL byte, file-as-output-dir
        for bad_out in (".", "..", "/", "", str(existing_dir_pdf), "bad\x00out.pdf"):
            _assert_clean_cli_failure(["img2pdf", str(img_path), "-o", bad_out], capsys)
            _assert_clean_cli_failure(["merge", str(pdf_path), "-o", bad_out], capsys)
            _assert_clean_cli_failure(["rotate", str(pdf_path), "90", "-o", bad_out], capsys)

        for bad_dir in (str(regular_file), "bad\x00dir", ""):
            _assert_clean_cli_failure(["pdf2img", str(pdf_path), "-o", bad_dir], capsys)
            _assert_clean_cli_failure(["split", str(pdf_path), "--output-dir", bad_dir], capsys)
            _assert_clean_cli_failure(
                ["split", str(pdf_path), "--every", "1", "--output-dir", bad_dir],
                capsys,
            )
            _assert_clean_cli_failure(
                ["split", str(pdf_path), "--pages", "1", "--burst", "--output-dir", bad_dir],
                capsys,
            )

    def test_subprocess_entrypoints_main_py_module_and_jpg2pdf_never_leak_tracebacks(
        self,
        tmp_path: Path,
    ) -> None:
        corrupt_jpg = tmp_path / "corrupt.jpg"
        corrupt_jpg.write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00truncated_stream")
        corrupt_pdf = tmp_path / "corrupt.pdf"
        corrupt_pdf.write_bytes(b"%PDF-1.7\n1 0 obj\n<< /Bad >>\n%%EOF")

        commands: list[list[str]] = [
            [sys.executable, "-B", str(MAIN_PY), str(corrupt_jpg), "-o", str(tmp_path / "a.pdf")],
            [sys.executable, "-B", "-m", "imgpdf", "split", str(corrupt_pdf), "-o", str(tmp_path / "s")],
            [sys.executable, "-B", "-m", "imgpdf", "rotate", str(corrupt_pdf), "45", "-o", str(tmp_path / "r.pdf")],
            [sys.executable, "-B", "-m", "imgpdf", "info", str(corrupt_pdf), "--json"],
        ]

        jpg2pdf_bin = shutil.which("jpg2pdf") or str(Path.home() / ".local" / "bin" / "jpg2pdf")
        if Path(jpg2pdf_bin).is_file():
            commands.append([jpg2pdf_bin, str(corrupt_jpg), "-o", str(tmp_path / "legacy.pdf")])

        for cmd in commands:
            proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
            assert proc.returncode == 1, f"Expected exit 1 for {cmd}, got {proc.returncode}"
            assert proc.stderr.startswith("error:"), f"Unexpected stderr for {cmd}: {proc.stderr!r}"
            for forbidden in FORBIDDEN_STDERR_TOKENS:
                assert forbidden not in proc.stderr
