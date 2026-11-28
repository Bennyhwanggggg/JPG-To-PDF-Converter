"""imgpdf: Multi-format Image <-> PDF conversion and document manipulation toolkit."""

from __future__ import annotations

from imgpdf.cli import __version__, build_parser, entrypoint, run_cli
from imgpdf.formats import (
    IMAGE_INPUT_EXTENSIONS,
    OUTPUT_IMAGE_FORMATS,
    ensure_image_plugins,
    get_supported_capabilities,
)
from imgpdf.image_to_pdf import ImageToPdfResult, append_image_to_doc, images_to_pdf
from imgpdf.pdf_ops import (
    MergeResult,
    RotateResult,
    SplitResult,
    format_inspection_text,
    inspect_file,
    merge_documents,
    rotate_pdf,
    split_pdf,
)
from imgpdf.pdf_to_image import PdfToImagesResult, pdf_to_images
from imgpdf.utils import (
    CliError,
    CorruptDocumentError,
    FormatNotSupportedError,
    IMAGE_EXTENSIONS,
    ImgPdfError,
    InvalidPageSpecError,
    NoInputsFoundError,
    PDF_EXTENSIONS,
    parse_color,
    parse_margin,
    parse_page_groups,
    parse_page_spec,
    split_path_and_page_spec,
    validate_dpi,
    validate_quality,
)

__all__ = [
    "__version__",
    "CliError",
    "CorruptDocumentError",
    "FormatNotSupportedError",
    "IMAGE_EXTENSIONS",
    "IMAGE_INPUT_EXTENSIONS",
    "ImageToPdfResult",
    "ImgPdfError",
    "InvalidPageSpecError",
    "MergeResult",
    "NoInputsFoundError",
    "OUTPUT_IMAGE_FORMATS",
    "PDF_EXTENSIONS",
    "PdfToImagesResult",
    "RotateResult",
    "SplitResult",
    "append_image_to_doc",
    "build_parser",
    "ensure_image_plugins",
    "entrypoint",
    "format_inspection_text",
    "get_supported_capabilities",
    "images_to_pdf",
    "inspect_file",
    "merge_documents",
    "parse_color",
    "parse_margin",
    "parse_page_groups",
    "parse_page_spec",
    "pdf_to_images",
    "rotate_pdf",
    "run_cli",
    "split_path_and_page_spec",
    "split_pdf",
    "validate_dpi",
    "validate_quality",
]
