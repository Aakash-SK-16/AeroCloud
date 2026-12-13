#!/bin/bash
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-8080}"

clear || true
echo "============================================================"
echo "        GAE LAUNCHER — Cloud Web Application"
echo "        BILLING-FREE LOCAL MODE"
echo "============================================================"
echo
echo "Project: $PROJECT_DIR"
echo "URL:     http://localhost:${PORT}"
echo

# Prefer Google's App Engine local development server when it is installed.
if command -v gcloud >/dev/null 2>&1; then
  SDK_ROOT="$(gcloud info --format='value(installation.sdk_root)' 2>/dev/null || true)"
  DEV_APPSERVER="$SDK_ROOT/bin/dev_appserver.py"
  if [ -n "$SDK_ROOT" ] && [ -f "$DEV_APPSERVER" ]; then
    echo "GAE local development server detected."
    echo "Starting from app.yaml (no cloud billing required)..."
    echo
    PROJECT_ID="${GAE_PROJECT_ID:-$(gcloud config get-value project 2>/dev/null | tr -d '\r')}"
    [ -z "$PROJECT_ID" ] || [ "$PROJECT_ID" = "(unset)" ] && PROJECT_ID="local-development"

    # The legacy App Engine dev_appserver imports Python's cgi module,
    # which was removed in Python 3.13. Prefer a compatible interpreter.
    GAE_PYTHON=""
    for candidate in python3.12 python3.11; do
      if command -v "$candidate" >/dev/null 2>&1; then
        GAE_PYTHON="$(command -v "$candidate")"
        break
      fi
    done

    if [ -z "$GAE_PYTHON" ]; then
      echo "ERROR: The App Engine Launcher requires Python 3.12 or 3.11."
      echo
      echo "Your current python3 is: $(python3 --version 2>&1)"
      echo
      echo "Install Python 3.12 with Homebrew:"
      echo "  brew install python@3.12"
      echo
      echo "Then launch again:"
      echo "  ./launcher/GAE_Launcher.command"
      echo
      echo "This is a local App Engine compatibility requirement; it does not require billing."
      exit 1
    fi

    echo "Using compatible App Engine Python: $($GAE_PYTHON --version)"
    "$GAE_PYTHON" "$DEV_APPSERVER" --application="$PROJECT_ID" --port="$PORT" app.yaml
    exit $?
  fi
fi

# Billing-free fallback: run the exact same Flask application locally.
# This path does not call Google Cloud APIs and does not require a billing account.
if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: Python 3 is required."
  exit 1
fi

PYTHON_BIN="$(command -v python3)"
VENV="$PROJECT_DIR/.venv"

if [ ! -x "$VENV/bin/python" ]; then
  echo "Creating local Python environment..."
  "$PYTHON_BIN" -m venv "$VENV"
fi

source "$VENV/bin/activate"

if ! python -c 'import flask' >/dev/null 2>&1; then
  echo "Installing local application dependencies..."
  python -m pip install --upgrade pip
  python -m pip install -r requirements.txt
fi

echo
echo "============================================================"
echo "  GAE Launcher local mode is ready"
echo "  App Engine descriptor: app.yaml"
echo "  Application:            Flask WSGI app"
echo "  Billing required:      NO"
echo "  Open:                   http://localhost:${PORT}"
echo "============================================================"
echo

export PORT
export GAE_ENV="local"
export GAE_SERVICE="default"
export GAE_VERSION="local"
export GOOGLE_CLOUD_PROJECT="local-development"

python main.py
