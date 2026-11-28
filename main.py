"""CLI entrypoint for the Multi-Format Image <-> PDF & Document Toolkit."""

from __future__ import annotations

from typing import Sequence

from imgpdf.cli import entrypoint, run_cli


def main(argv: Sequence[str] | None = None) -> int:
    """Run the imgpdf CLI and return an exit status code."""
    return run_cli(argv)


if __name__ == "__main__":
    entrypoint()
