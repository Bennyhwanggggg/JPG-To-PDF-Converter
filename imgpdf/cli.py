"""Command-line interface for the imgpdf toolkit."""

from __future__ import annotations

import argparse
import importlib
import json
from pathlib import Path
import re
import shlex
import sys
from typing import TYPE_CHECKING, Any, Literal, NoReturn, Sequence

if TYPE_CHECKING:
    from imgpdf.image_to_pdf import AllFramesPolicy

__version__ = "1.0.0"

SUBCOMMANDS: frozenset[str] = frozenset(
    {
        "img2pdf",
        "images-to-pdf",
        "convert",
        "pdf2img",
        "pdf-to-images",
        "merge",
        "split",
        "rotate",
        "info",
    }
)

LEGACY_DEFAULT_FOLDER = Path("./images_to_convert")

_SIGNED_VALUE_FLAGS = frozenset(
    {
        "--margin",
        "--dpi",
        "--quality",
        "--every",
        "--rotate",
        "-d",
        "--degrees",
        "--angle",
        "-p",
        "--pages",
    }
)
_NEGATIVE_ARG_RE = re.compile(r"^-[0-9.]")

_DEPENDENCY_PACKAGES: dict[str, str] = {
    "PIL": "Pillow",
    "pymupdf": "PyMuPDF",
    "fitz": "PyMuPDF",
    "pypdf": "pypdf",
    "pillow_heif": "pillow-heif",
}

_LEGACY_CLI_EXPORTS: dict[str, str] = {
    "AllFramesPolicy": "imgpdf.image_to_pdf",
    "images_to_pdf": "imgpdf.image_to_pdf",
    "format_inspection_text": "imgpdf.pdf_ops",
    "inspect_file": "imgpdf.pdf_ops",
    "merge_documents": "imgpdf.pdf_ops",
    "rotate_pdf": "imgpdf.pdf_ops",
    "split_pdf": "imgpdf.pdf_ops",
    "pdf_to_images": "imgpdf.pdf_to_image",
    "CliError": "imgpdf.utils",
}


class _BootstrapCliError(Exception):
    """Fallback CLI error used when third-party libraries are not installed."""


def _resolve_cli_error_cls() -> type[Exception]:
    try:
        from imgpdf.utils import CliError

        return CliError
    except ModuleNotFoundError:
        return _BootstrapCliError


def _caught_cli_error_types() -> tuple[type[Exception], ...]:
    cli_err = _resolve_cli_error_cls()
    if cli_err is _BootstrapCliError:
        return (_BootstrapCliError,)
    return (cli_err, _BootstrapCliError)


def _format_missing_dependency_message(
    exc: ModuleNotFoundError,
    cli_args: Sequence[str],
) -> str:
    missing_mod = (exc.name or "").split(".")[0] or str(exc)
    pkg_name = _DEPENDENCY_PACKAGES.get(missing_mod, missing_mod)
    arg_tail = f" {shlex.join(cli_args)}" if cli_args else ""
    return (
        f"error: Missing required Python dependency '{pkg_name}' (module '{missing_mod}').\n"
        "Run in one command with automatic dependency setup:\n"
        f"  ./start.sh cli{arg_tail}\n"
        f"  uv run main.py{arg_tail}\n"
        "Or install into a local virtual environment:\n"
        "  python3 -m venv .venv && .venv/bin/pip install -e ."
    )


class CliArgumentParser(argparse.ArgumentParser):
    """ArgumentParser subclass that converts parse errors into clean ``CliError`` exceptions."""

    def error(self, message: str) -> NoReturn:
        raise _resolve_cli_error_cls()(message)


def _normalize_signed_flag_args(argv: Sequence[str]) -> list[str]:
    """Rewrite ``--margin -5mm`` as ``--margin=-5mm`` so negative unit values parse cleanly."""
    out: list[str] = []
    i = 0
    n = len(argv)
    while i < n:
        tok = argv[i]
        if tok in _SIGNED_VALUE_FLAGS and (i + 1) < n and _NEGATIVE_ARG_RE.match(argv[i + 1]):
            out.append(f"{tok}={argv[i + 1]}")
            i += 2
            continue
        out.append(tok)
        i += 1
    return out


def _add_image_layout_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--bg-color",
        "--background",
        dest="bg_color",
        default="#FFFFFF",
        help="Background color for transparent images (hex or CSS name, default: #FFFFFF).",
    )
    parser.add_argument(
        "--page-size",
        type=str.lower,
        choices=("fit", "a4", "letter", "legal"),
        default="fit",
        help="Page size: 'fit' matches image dimensions (default), or a4/letter/legal.",
    )
    parser.add_argument(
        "--orientation",
        type=str.lower,
        choices=("auto", "portrait", "landscape"),
        default="auto",
        help="Page orientation for fixed paper sizes (default: auto).",
    )
    parser.add_argument(
        "--margin",
        default="0",
        help="Non-negative page margin in points or with unit suffix e.g. '36', '10mm', '0.5in'.",
    )
    parser.add_argument(
        "--fit",
        type=str.lower,
        choices=("contain", "cover", "stretch"),
        default="contain",
        help="How images fit fixed pages: contain (default), cover, or stretch.",
    )
    parser.add_argument(
        "--rotate",
        type=int,
        choices=(0, 90, 180, 270),
        default=0,
        help="Clockwise rotation in degrees applied to input pages/images (default: 0).",
    )
    parser.add_argument(
        "--dpi",
        type=float,
        default=None,
        help="Override image/SVG DPI (1-2400) when calculating PDF page dimensions.",
    )
    parser.add_argument(
        "--quality",
        type=int,
        default=None,
        metavar="1-100",
        help="JPEG encoding quality (1-100). Omit for lossless passthrough/PNG preservation.",
    )
    parser.add_argument(
        "--no-auto-orient",
        "--no-exif-orient",
        dest="no_auto_orient",
        action="store_true",
        help="Disable automatic EXIF orientation transposition.",
    )
    frame_group = parser.add_mutually_exclusive_group()
    frame_group.add_argument(
        "--all-frames",
        action="store_true",
        help="Expand all frames of multi-frame GIF/WebP/APNG as well as multi-page TIFF.",
    )
    frame_group.add_argument(
        "--single-frame",
        action="store_true",
        help="Only use the first frame/page of multi-page TIFF or animated images.",
    )
    parser.add_argument("--title", default=None, help="Set PDF document Title metadata.")
    parser.add_argument("--author", default=None, help="Set PDF document Author metadata.")


def _resolve_frames_policy(args: argparse.Namespace) -> AllFramesPolicy | Literal["auto"] | bool:
    if getattr(args, "all_frames", False):
        return True
    if getattr(args, "single_frame", False):
        return False
    return "auto"


def build_parser() -> CliArgumentParser:
    parser = CliArgumentParser(
        prog="imgpdf",
        description="Multi-format Image <-> PDF converter and PDF document toolkit.",
    )
    parser.add_argument(
        "-V",
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )

    subparsers = parser.add_subparsers(dest="command", metavar="COMMAND", parser_class=CliArgumentParser)

    # 1. img2pdf / images-to-pdf / convert
    p_img2pdf = subparsers.add_parser(
        "img2pdf",
        aliases=["images-to-pdf", "convert"],
        help="Convert one or more images (files, folders, globs) of any format into a PDF.",
    )
    p_img2pdf.add_argument(
        "inputs",
        nargs="+",
        help="Input image file(s), directory(ies), or glob pattern(s).",
    )
    p_img2pdf.add_argument(
        "-o",
        "--output",
        default="output.pdf",
        help="Output PDF file path (default: output.pdf).",
    )
    p_img2pdf.add_argument(
        "--sort",
        type=str.lower,
        choices=("none", "name", "natural", "mtime"),
        default="none",
        help="Sort order for inputs: none (exact order, default), name, natural, or mtime.",
    )
    p_img2pdf.add_argument(
        "--reverse",
        action="store_true",
        help="Reverse the final image order.",
    )
    p_img2pdf.add_argument(
        "--no-recursive",
        action="store_true",
        help="Do not recurse into subdirectories when scanning folders.",
    )
    _add_image_layout_args(p_img2pdf)
    p_img2pdf.add_argument("-q", "--quiet", action="store_true", help="Suppress status output.")

    # 2. pdf2img / pdf-to-images
    p_pdf2img = subparsers.add_parser(
        "pdf2img",
        aliases=["pdf-to-images"],
        help="Render PDF pages to raster images (PNG, JPG, WebP, BMP, TIFF, GIF, ICO, etc.).",
    )
    p_pdf2img.add_argument("input", help="Input PDF file path.")
    p_pdf2img.add_argument(
        "-f",
        "--format",
        dest="fmt",
        default="png",
        help="Output image format: png (default), jpg/jpeg, webp, bmp, tiff, gif, ico, ppm, avif, heic.",
    )
    p_pdf2img.add_argument(
        "--dpi",
        type=float,
        default=150.0,
        help="Rendering resolution in DPI, 1-2400 (default: 150).",
    )
    p_pdf2img.add_argument(
        "-p",
        "--pages",
        default="all",
        help="Page range selector, e.g. '1-3,5,8-10' or 'all' (default: all).",
    )
    p_pdf2img.add_argument(
        "--quality",
        type=int,
        default=90,
        metavar="1-100",
        help="Encoding quality (1-100) for lossy formats such as JPG/WebP/AVIF/HEIC (default: 90).",
    )
    p_pdf2img.add_argument(
        "--prefix",
        default=None,
        help="Filename prefix for rendered images (defaults to input PDF stem).",
    )
    p_pdf2img.add_argument(
        "-o",
        "--output-dir",
        dest="output_dir",
        default=".",
        help="Directory to write rendered page images (default: current directory).",
    )
    p_pdf2img.add_argument("-q", "--quiet", action="store_true", help="Suppress status output.")

    # 3. merge
    p_merge = subparsers.add_parser(
        "merge",
        help="Merge multiple PDFs (supports file.pdf:1-3 slices) and/or images/SVGs into a single PDF.",
    )
    p_merge.add_argument(
        "inputs",
        nargs="+",
        help="Input PDFs (optionally with :page-range suffix) and/or images in desired order.",
    )
    p_merge.add_argument(
        "-o",
        "--output",
        required=True,
        help="Output merged PDF path.",
    )
    p_merge.add_argument(
        "-p",
        "--pages",
        default=None,
        help="Optional default page range applied to PDF inputs without an inline :slice.",
    )
    _add_image_layout_args(p_merge)
    p_merge.add_argument("-q", "--quiet", action="store_true", help="Suppress status output.")

    # 4. split
    p_split = subparsers.add_parser(
        "split",
        help="Burst a PDF into single pages, split every N pages, or extract page ranges.",
    )
    p_split.add_argument("input", help="Input PDF file path.")
    p_split.add_argument(
        "-o",
        "--output",
        default=None,
        help="Output PDF file path (when extracting into one PDF) or output directory.",
    )
    p_split.add_argument(
        "--output-dir",
        default=None,
        help="Directory for split PDF files.",
    )
    p_split.add_argument(
        "--every",
        type=int,
        default=None,
        metavar="N",
        help="Split into chunks of N pages each.",
    )
    p_split.add_argument(
        "-p",
        "--pages",
        default=None,
        help="Page range(s) to extract, e.g. '1-3,5'.",
    )
    p_split.add_argument(
        "--per-range",
        action="store_true",
        help="Write a separate PDF for each comma-separated range in --pages.",
    )
    p_split.add_argument(
        "--burst",
        action="store_true",
        help="Write individual single-page PDFs.",
    )
    p_split.add_argument(
        "--prefix",
        default=None,
        help="Filename prefix for generated split PDFs (defaults to input PDF stem).",
    )
    p_split.add_argument("-q", "--quiet", action="store_true", help="Suppress status output.")

    # 5. rotate
    p_rotate = subparsers.add_parser(
        "rotate",
        help="Rotate all or selected pages in a PDF by 90, 180, or 270 degrees.",
    )
    p_rotate.add_argument("input", help="Input PDF file path.")
    p_rotate.add_argument(
        "degrees",
        nargs="?",
        type=int,
        default=None,
        help="Clockwise rotation angle (90, 180, 270, or -90).",
    )
    p_rotate.add_argument(
        "-d",
        "--degrees",
        "--angle",
        dest="degrees_flag",
        type=int,
        default=None,
        help="Clockwise rotation angle (alternative to positional degrees).",
    )
    p_rotate.add_argument(
        "-o",
        "--output",
        required=True,
        help="Output rotated PDF file path.",
    )
    p_rotate.add_argument(
        "-p",
        "--pages",
        default="all",
        help="Page range selector to rotate (default: all).",
    )
    p_rotate.add_argument("-q", "--quiet", action="store_true", help="Suppress status output.")

    # 6. info
    p_info = subparsers.add_parser(
        "info",
        help="Inspect metadata, page/frame count, and dimensions of PDFs or images.",
    )
    p_info.add_argument("inputs", nargs="+", help="One or more PDF or image file paths.")
    p_info.add_argument(
        "--json",
        dest="as_json",
        action="store_true",
        help="Emit structured JSON output.",
    )

    return parser


def run_cli(argv: Sequence[str] | None = None) -> int:
    user_args = list(sys.argv[1:] if argv is None else argv)
    raw_args = list(user_args)

    if not raw_args:
        if LEGACY_DEFAULT_FOLDER.is_dir():
            raw_args = ["img2pdf", str(LEGACY_DEFAULT_FOLDER), "-o", "output.pdf"]
        else:
            parser = build_parser()
            parser.print_help()
            return 0
    elif raw_args[0] not in SUBCOMMANDS and raw_args[0] not in ("-h", "--help", "-V", "--version"):
        raw_args = ["img2pdf", *raw_args]

    normalized_args = _normalize_signed_flag_args(raw_args)
    parser = build_parser()

    try:
        args = parser.parse_args(normalized_args)
        cmd = args.command

        if cmd in ("img2pdf", "images-to-pdf", "convert"):
            from imgpdf.image_to_pdf import images_to_pdf

            res = images_to_pdf(
                args.inputs,
                args.output,
                sort=args.sort,
                reverse=args.reverse,
                recursive=not args.no_recursive,
                auto_orient=not args.no_auto_orient,
                bg_color=args.bg_color,
                page_size=args.page_size,
                orientation=args.orientation,
                margin=args.margin,
                fit=args.fit,
                rotate=args.rotate,
                dpi=args.dpi,
                quality=args.quality,
                all_frames=_resolve_frames_policy(args),
                title=args.title,
                author=args.author,
            )
            if not args.quiet:
                print(f"Created {res.output_path} ({res.page_count} page(s))")
            return 0

        if cmd in ("pdf2img", "pdf-to-images"):
            from imgpdf.pdf_to_image import pdf_to_images

            res_img = pdf_to_images(
                args.input,
                args.output_dir,
                fmt=args.fmt,
                dpi=args.dpi,
                pages=args.pages,
                quality=args.quality,
                prefix=args.prefix,
            )
            if not args.quiet:
                print(
                    f"Rendered {len(res_img.output_paths)} {res_img.image_format} image(s) "
                    f"at {res_img.dpi:g} DPI to {args.output_dir}"
                )
            return 0

        if cmd == "merge":
            from imgpdf.pdf_ops import merge_documents

            res_merge = merge_documents(
                args.inputs,
                args.output,
                pages=args.pages,
                auto_orient=not args.no_auto_orient,
                bg_color=args.bg_color,
                page_size=args.page_size,
                orientation=args.orientation,
                margin=args.margin,
                fit=args.fit,
                rotate=args.rotate,
                dpi=args.dpi,
                quality=args.quality,
                all_frames=_resolve_frames_policy(args),
                title=args.title,
                author=args.author,
            )
            if not args.quiet:
                print(
                    f"Merged {res_merge.input_count} input(s) -> {res_merge.output_path} "
                    f"({res_merge.page_count} page(s))"
                )
            return 0

        if cmd == "split":
            from imgpdf.pdf_ops import split_pdf

            res_split = split_pdf(
                args.input,
                output=args.output,
                output_dir=args.output_dir,
                every=args.every,
                pages=args.pages,
                per_range=args.per_range,
                burst=args.burst,
                prefix=args.prefix,
            )
            if not args.quiet:
                print(
                    f"Split {res_split.input_path} into {len(res_split.output_paths)} PDF file(s)"
                )
            return 0

        if cmd == "rotate":
            deg = args.degrees_flag if args.degrees_flag is not None else args.degrees
            if deg is None:
                raise _resolve_cli_error_cls()(
                    "rotation angle is required (e.g. 'imgpdf rotate in.pdf 90 -o out.pdf' or '--degrees 90')."
                )
            from imgpdf.pdf_ops import rotate_pdf

            res_rot = rotate_pdf(
                args.input,
                args.output,
                deg,
                pages=args.pages,
            )
            if not args.quiet:
                print(
                    f"Rotated {len(res_rot.rotated_pages)}/{res_rot.total_pages} page(s) by "
                    f"{res_rot.degrees}° -> {res_rot.output_path}"
                )
            return 0

        if cmd == "info":
            from imgpdf.pdf_ops import format_inspection_text, inspect_file

            records = [inspect_file(p) for p in args.inputs]
            if args.as_json:
                payload = records[0] if len(records) == 1 else records
                print(json.dumps(payload, indent=2, allow_nan=False))
            else:
                print("\n\n".join(format_inspection_text(rec) for rec in records))
            return 0

        parser.print_help()
        return 0

    except ModuleNotFoundError as exc:
        print(_format_missing_dependency_message(exc, user_args or raw_args), file=sys.stderr)
        return 1
    except _caught_cli_error_types() as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except (OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


def entrypoint() -> None:
    raise SystemExit(run_cli())


def __getattr__(name: str) -> Any:
    target_module = _LEGACY_CLI_EXPORTS.get(name)
    if target_module is not None:
        module = importlib.import_module(target_module)
        value = getattr(module, name)
        globals()[name] = value
        return value
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
