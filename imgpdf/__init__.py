"""imgpdf: Multi-format Image <-> PDF conversion and document manipulation toolkit."""

from __future__ import annotations

import importlib
from typing import TYPE_CHECKING, Any

from imgpdf.cli import __version__, build_parser, entrypoint, run_cli

if TYPE_CHECKING:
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

_LAZY_EXPORTS: dict[str, str] = {
    "IMAGE_INPUT_EXTENSIONS": "imgpdf.formats",
    "OUTPUT_IMAGE_FORMATS": "imgpdf.formats",
    "ensure_image_plugins": "imgpdf.formats",
    "get_supported_capabilities": "imgpdf.formats",
    "ImageToPdfResult": "imgpdf.image_to_pdf",
    "append_image_to_doc": "imgpdf.image_to_pdf",
    "images_to_pdf": "imgpdf.image_to_pdf",
    "MergeResult": "imgpdf.pdf_ops",
    "RotateResult": "imgpdf.pdf_ops",
    "SplitResult": "imgpdf.pdf_ops",
    "format_inspection_text": "imgpdf.pdf_ops",
    "inspect_file": "imgpdf.pdf_ops",
    "merge_documents": "imgpdf.pdf_ops",
    "rotate_pdf": "imgpdf.pdf_ops",
    "split_pdf": "imgpdf.pdf_ops",
    "PdfToImagesResult": "imgpdf.pdf_to_image",
    "pdf_to_images": "imgpdf.pdf_to_image",
    "CliError": "imgpdf.utils",
    "CorruptDocumentError": "imgpdf.utils",
    "FormatNotSupportedError": "imgpdf.utils",
    "IMAGE_EXTENSIONS": "imgpdf.utils",
    "ImgPdfError": "imgpdf.utils",
    "InvalidPageSpecError": "imgpdf.utils",
    "NoInputsFoundError": "imgpdf.utils",
    "PDF_EXTENSIONS": "imgpdf.utils",
    "parse_color": "imgpdf.utils",
    "parse_margin": "imgpdf.utils",
    "parse_page_groups": "imgpdf.utils",
    "parse_page_spec": "imgpdf.utils",
    "split_path_and_page_spec": "imgpdf.utils",
    "validate_dpi": "imgpdf.utils",
    "validate_quality": "imgpdf.utils",
}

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


def __getattr__(name: str) -> Any:
    target_module = _LAZY_EXPORTS.get(name)
    if target_module is not None:
        module = importlib.import_module(target_module)
        value = getattr(module, name)
        globals()[name] = value
        return value
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
