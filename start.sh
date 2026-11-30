#!/usr/bin/env sh
# POSIX one-command local launcher for OpenPDF Web Studio (web/) and Python CLI (imgpdf).
set -eu

REPO_ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"

print_help() {
  cat <<'EOF'
OpenPDF — One-Command Local Launcher

Usage:
  ./start.sh                 Auto-install web dependencies if missing and start Vite dev server (http://localhost:5173/)
  ./start.sh dev [args...]   Start OpenPDF Web Studio dev server (alias: ./start.sh web)
  ./start.sh preview [args]  Build dist/ automatically if missing and start local production preview (http://127.0.0.1:4173/)
  ./start.sh build [args...] Typecheck, bundle, and pre-render all 17 OpenPDF static routes into web/dist/
  ./start.sh cli [args...]   Auto-bootstrap .venv (or run via uv) and invoke the local `imgpdf` Python CLI
  ./start.sh --help          Show this help message

Examples:
  ./start.sh
  ./start.sh preview
  ./start.sh cli --help
  ./start.sh cli info sample.pdf --json
EOF
}

bootstrap_and_run_cli() {
  if [ -x "$REPO_ROOT/.venv/bin/imgpdf" ]; then
    exec "$REPO_ROOT/.venv/bin/imgpdf" "$@"
  fi

  if command -v uv >/dev/null 2>&1; then
    cd "$REPO_ROOT"
    exec uv run main.py "$@"
  fi

  PYTHON_BIN="${PYTHON:-python3}"
  if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
    echo "error: '$PYTHON_BIN' not found on PATH. Install Python 3.10+ or uv." >&2
    exit 1
  fi

  echo "[OpenPDF CLI] Bootstrapping local Python virtual environment at .venv..." >&2
  if "$PYTHON_BIN" -m venv "$REPO_ROOT/.venv" >/dev/null 2>&1; then
    "$REPO_ROOT/.venv/bin/python" -m pip install -e "$REPO_ROOT" >&2
  elif command -v pip3 >/dev/null 2>&1; then
    rm -rf "$REPO_ROOT/.venv"
    "$PYTHON_BIN" -m venv --without-pip "$REPO_ROOT/.venv"
    pip3 --python "$REPO_ROOT/.venv/bin/python" install pip >&2
    "$REPO_ROOT/.venv/bin/python" -m pip install -e "$REPO_ROOT" >&2
  else
    echo "error: Python 'venv' (ensurepip) is unavailable. On Debian/Ubuntu install 'python3-venv' or install 'uv'." >&2
    exit 1
  fi

  exec "$REPO_ROOT/.venv/bin/imgpdf" "$@"
}

MODE="${1:-dev}"

case "$MODE" in
  -h|--help|help)
    print_help
    exit 0
    ;;
  dev|web|start)
    if [ "$#" -gt 0 ]; then
      shift
    fi
    exec node "$REPO_ROOT/scripts/run-web.mjs" dev "$@"
    ;;
  preview)
    shift
    exec node "$REPO_ROOT/scripts/run-web.mjs" preview "$@"
    ;;
  build)
    shift
    exec node "$REPO_ROOT/scripts/run-web.mjs" build "$@"
    ;;
  cli)
    shift
    bootstrap_and_run_cli "$@"
    ;;
  *)
    # Forward unknown flags (e.g. `./start.sh --port 3000`) directly to Vite dev
    exec node "$REPO_ROOT/scripts/run-web.mjs" dev "$@"
    ;;
esac
