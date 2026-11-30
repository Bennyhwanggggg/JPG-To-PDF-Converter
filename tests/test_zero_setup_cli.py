"""Zero-setup Python CLI, PEP 723 metadata, lazy import, and dev-dependency parity tests."""

from __future__ import annotations

import os
from pathlib import Path
import re
import subprocess
import sys
from typing import Any

import pytest

import imgpdf

try:
    import tomllib  # Python 3.11+
except ModuleNotFoundError:  # pragma: no cover - Python 3.10 fallback
    tomllib = None  # type: ignore[assignment]

REPO_ROOT = Path(__file__).resolve().parents[1]
MAIN_PY = REPO_ROOT / "main.py"
PYPROJECT_TOML = REPO_ROOT / "pyproject.toml"
REQUIREMENTS_TXT = REPO_ROOT / "requirements.txt"

PEP723_BLOCK_RE = re.compile(
    r"(?m)^# /// (?P<type>[a-zA-Z0-9-]+)$\n(?P<content>(?:^#(?:| .*)$\n)+)^# ///$"
)

SITECUSTOMIZE_HOOK = """\
import importlib.abc
import os
import sys

_BLOCKED = {
    name.strip()
    for name in os.environ.get(
        "IMGPDF_TEST_BLOCK_IMPORTS",
        "PIL,fitz,pymupdf,pypdf,pillow_heif",
    ).split(",")
    if name.strip()
}


class _BlockThirdPartyFinder(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        top = fullname.split(".", 1)[0]
        if top in _BLOCKED:
            raise ModuleNotFoundError(f"No module named {top!r}", name=top)
        return None


sys.meta_path.insert(0, _BlockThirdPartyFinder())
"""


def _parse_toml_bytes(raw: str) -> dict[str, Any]:
    if tomllib is not None:
        return tomllib.loads(raw)
    # Minimal Python 3.10 fallback for simple string/array TOML blocks in tests
    data: dict[str, Any] = {}
    req_py = re.search(r'^requires-python\s*=\s*"([^"]+)"', raw, flags=re.MULTILINE)
    if req_py:
        data["requires-python"] = req_py.group(1)
    deps_match = re.search(r"dependencies\s*=\s*\[(.*?)\]", raw, flags=re.DOTALL)
    if deps_match:
        data["dependencies"] = re.findall(r'"([^"]+)"', deps_match.group(1))
    return data


def _extract_pep723_script_metadata(source_text: str) -> dict[str, Any]:
    matches = list(PEP723_BLOCK_RE.finditer(source_text))
    assert len(matches) == 1, f"Expected exactly 1 PEP 723 block in main.py, found {len(matches)}"
    match = matches[0]
    assert match.group("type") == "script"
    uncommented_lines: list[str] = []
    for line in match.group("content").splitlines():
        if line == "#":
            uncommented_lines.append("")
        elif line.startswith("# "):
            uncommented_lines.append(line[2:])
        else:  # pragma: no cover
            raise AssertionError(f"Malformed PEP 723 comment line: {line!r}")
    return _parse_toml_bytes("\n".join(uncommented_lines) + "\n")


@pytest.fixture()
def bare_python_env(tmp_path: Path) -> dict[str, str]:
    """Environment with a `sitecustomize.py` meta_path hook blocking third-party packages."""
    hook_dir = tmp_path / "bare_site"
    hook_dir.mkdir(parents=True, exist_ok=True)
    (hook_dir / "sitecustomize.py").write_text(SITECUSTOMIZE_HOOK, encoding="utf-8")

    env = os.environ.copy()
    env.pop("PYTHONSAFEPATH", None)
    existing = env.get("PYTHONPATH", "")
    parts = [str(hook_dir), str(REPO_ROOT)]
    if existing:
        parts.append(existing)
    env["PYTHONPATH"] = os.pathsep.join(parts)
    env["IMGPDF_TEST_BLOCK_IMPORTS"] = "PIL,fitz,pymupdf,pypdf,pillow_heif"
    return env


class TestZeroSetupStdlibHelpAndVersion:
    def test_meta_path_hook_genuinely_blocks_third_party_imports(
        self,
        bare_python_env: dict[str, str],
    ) -> None:
        for mod in ("PIL", "fitz", "pymupdf", "pypdf", "pillow_heif"):
            proc = subprocess.run(
                [sys.executable, "-c", f"import {mod}"],
                env=bare_python_env,
                capture_output=True,
                text=True,
                check=False,
            )
            assert proc.returncode != 0
            assert "ModuleNotFoundError" in proc.stderr

    @pytest.mark.parametrize(
        "cli_args",
        [
            [],
            ["--help"],
            ["-h"],
            ["--version"],
            ["-V"],
            ["img2pdf", "--help"],
            ["images-to-pdf", "--help"],
            ["convert", "--help"],
            ["pdf2img", "--help"],
            ["pdf-to-images", "--help"],
            ["merge", "--help"],
            ["split", "--help"],
            ["rotate", "--help"],
            ["info", "--help"],
        ],
    )
    def test_main_py_and_module_help_and_version_succeed_without_dependencies(
        self,
        tmp_path: Path,
        bare_python_env: dict[str, str],
        cli_args: list[str],
    ) -> None:
        empty_cwd = tmp_path / "empty_workdir"
        empty_cwd.mkdir(exist_ok=True)

        for invocation in (
            [sys.executable, "-B", str(MAIN_PY), *cli_args],
            [sys.executable, "-B", "-m", "imgpdf", *cli_args],
        ):
            proc = subprocess.run(
                invocation,
                cwd=empty_cwd,
                env=bare_python_env,
                capture_output=True,
                text=True,
                check=False,
            )
            assert proc.returncode == 0, (
                f"Expected exit 0 for {invocation!r}, got {proc.returncode}: stderr={proc.stderr!r}"
            )
            assert proc.stderr == ""
            assert "Traceback" not in proc.stdout
            if cli_args in (["--version"], ["-V"]):
                assert "imgpdf" in proc.stdout
            else:
                assert "usage:" in proc.stdout

    def test_importing_imgpdf_package_is_lazy_and_loads_zero_third_party_modules(
        self,
        bare_python_env: dict[str, str],
    ) -> None:
        check_code = (
            "import sys, imgpdf; "
            "loaded = [m for m in ('PIL', 'fitz', 'pymupdf', 'pypdf', 'pillow_heif') if m in sys.modules]; "
            "assert not loaded, f'Unexpected eager imports: {loaded}'; "
            "p = imgpdf.build_parser(); "
            "assert p.prog == 'imgpdf'"
        )
        proc = subprocess.run(
            [sys.executable, "-B", "-c", check_code],
            env=bare_python_env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, proc.stderr

    def test_all_lazy_public_exports_resolve_in_installed_environment(self) -> None:
        for symbol in imgpdf.__all__:
            value = getattr(imgpdf, symbol)
            assert value is not None
        assert "images_to_pdf" in dir(imgpdf)
        assert "CliError" in dir(imgpdf)
        with pytest.raises(AttributeError):
            _ = imgpdf.__getattr__("nonexistent_imgpdf_symbol_xyz")


class TestActionableMissingDependencyGuidance:
    @pytest.mark.parametrize(
        "argv",
        [
            ["scan.jpg", "-o", "out.pdf"],
            ["img2pdf", "scan.jpg", "-o", "out.pdf"],
            ["pdf2img", "doc.pdf", "-o", "pages"],
            ["merge", "a.pdf", "b.pdf", "-o", "merged.pdf"],
            ["split", "doc.pdf", "--burst", "--output-dir", "parts"],
            ["rotate", "doc.pdf", "90", "-o", "rot.pdf"],
            ["info", "doc.pdf", "--json"],
        ],
    )
    def test_subcommands_without_deps_print_actionable_setup_guidance_without_traceback(
        self,
        tmp_path: Path,
        bare_python_env: dict[str, str],
        argv: list[str],
    ) -> None:
        proc = subprocess.run(
            [sys.executable, "-B", str(MAIN_PY), *argv],
            cwd=tmp_path,
            env=bare_python_env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 1
        assert proc.stderr.startswith("error: Missing required Python dependency")
        assert "./start.sh cli" in proc.stderr
        assert "uv run main.py" in proc.stderr
        assert "python3 -m venv .venv && .venv/bin/pip install -e ." in proc.stderr
        assert "Traceback" not in proc.stderr
        assert "ModuleNotFoundError" not in proc.stderr

    @pytest.mark.parametrize(
        ("blocked_imports", "argv", "expected_pkg"),
        [
            ("PIL", ["img2pdf", "a.jpg", "-o", "out.pdf"], "Pillow"),
            ("pymupdf,fitz", ["pdf2img", "a.pdf", "-o", "imgs"], "PyMuPDF"),
            ("pypdf", ["split", "a.pdf", "--burst"], "pypdf"),
        ],
    )
    def test_identifies_specific_missing_third_party_package(
        self,
        tmp_path: Path,
        bare_python_env: dict[str, str],
        blocked_imports: str,
        argv: list[str],
        expected_pkg: str,
    ) -> None:
        env = dict(bare_python_env)
        env["IMGPDF_TEST_BLOCK_IMPORTS"] = blocked_imports
        # Ensure dummy input exists when earlier imports succeed before the blocked library loads
        (tmp_path / "a.jpg").write_bytes(b"\xff\xd8\xff\xd9")
        (tmp_path / "a.pdf").write_bytes(b"%PDF-1.4\n%%EOF\n")

        proc = subprocess.run(
            [sys.executable, "-B", str(MAIN_PY), *argv],
            cwd=tmp_path,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 1
        assert f"'{expected_pkg}'" in proc.stderr
        assert "Traceback" not in proc.stderr

    @pytest.mark.parametrize(
        "bad_argv",
        [
            ["img2pdf", "--unknown-flag"],
            ["rotate", "in.pdf", "-o", "out.pdf"],
        ],
    )
    def test_argument_validation_errors_remain_clean_without_dependencies(
        self,
        tmp_path: Path,
        bare_python_env: dict[str, str],
        bad_argv: list[str],
    ) -> None:
        proc = subprocess.run(
            [sys.executable, "-B", str(MAIN_PY), *bad_argv],
            cwd=tmp_path,
            env=bare_python_env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 1
        assert proc.stderr.startswith("error:")
        assert "Traceback" not in proc.stderr


class TestPep723AndDevDependencyParity:
    def test_main_py_pep723_script_metadata_matches_pyproject_runtime_dependencies(self) -> None:
        main_text = MAIN_PY.read_text(encoding="utf-8")
        script_meta = _extract_pep723_script_metadata(main_text)

        pyproject_raw = PYPROJECT_TOML.read_text(encoding="utf-8")
        if tomllib is not None:
            project_table = tomllib.loads(pyproject_raw)["project"]
        else:  # pragma: no cover
            project_table = _parse_toml_bytes(pyproject_raw)

        assert script_meta["requires-python"] == project_table["requires-python"] == ">=3.10"
        assert script_meta["dependencies"] == project_table["dependencies"]

        pymupdf_specs = [d for d in script_meta["dependencies"] if d.lower().startswith("pymupdf")]
        assert len(pymupdf_specs) == 1
        assert "<2.0.0" in pymupdf_specs[0], (
            f"Expected pymupdf<2.0.0 cap to avoid onnxruntime/numpy transitive bloat, got {pymupdf_specs[0]!r}"
        )

    def test_pyyaml_and_runtime_dependencies_declared_in_pyproject_and_requirements(self) -> None:
        req_lines = [
            line.strip()
            for line in REQUIREMENTS_TXT.read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        req_lower = [line.lower() for line in req_lines]
        assert any(line.startswith("pyyaml") for line in req_lower), (
            f"requirements.txt must declare pyyaml for scripts/validate_ci_and_docs.py, got {req_lines!r}"
        )
        assert any(line.startswith("pytest") for line in req_lower)

        pyproject_raw = PYPROJECT_TOML.read_text(encoding="utf-8")
        if tomllib is not None:
            pyproject_data = tomllib.loads(pyproject_raw)
            runtime_deps: list[str] = pyproject_data["project"]["dependencies"]
            dev_deps: list[str] = pyproject_data["project"]["optional-dependencies"]["dev"]
            assert any(dep.lower().startswith("pyyaml") for dep in dev_deps), (
                f"pyproject.toml [project.optional-dependencies].dev missing pyyaml: {dev_deps!r}"
            )
            assert any(dep.lower().startswith("pytest") for dep in dev_deps)
            for runtime_dep in runtime_deps:
                assert runtime_dep in req_lines, (
                    f"Runtime dependency {runtime_dep!r} in pyproject.toml missing from requirements.txt"
                )
