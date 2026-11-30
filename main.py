#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = [
#     "Pillow>=10.3.0",
#     "pypdf>=4.2.0",
#     "pymupdf>=1.24.0,<2.0.0",
#     "pillow-heif>=0.16.0",
# ]
# ///
"""CLI entrypoint for the Multi-Format Image <-> PDF & Document Toolkit."""

from __future__ import annotations

from pathlib import Path
import sys
from typing import Sequence

_CHECKOUT_ROOT = Path(__file__).resolve().parent
if (_CHECKOUT_ROOT / "imgpdf").is_dir() and str(_CHECKOUT_ROOT) not in sys.path:
    sys.path.insert(0, str(_CHECKOUT_ROOT))

from imgpdf.cli import entrypoint, run_cli


def main(argv: Sequence[str] | None = None) -> int:
    """Run the imgpdf CLI and return an exit status code."""
    return run_cli(argv)


if __name__ == "__main__":
    entrypoint()
