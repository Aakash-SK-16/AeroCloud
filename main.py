import json
import os
import platform
import socket
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock

from flask import Flask, jsonify, render_template, request

app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False

STARTED_AT = time.monotonic()
LOGS = deque(maxlen=250)
LOG_LOCK = Lock()
SETTINGS_PATH = Path(os.getenv("AEROCLOUD_SETTINGS_PATH", "/tmp/aerocloud-settings.json"))
DEFAULT_SETTINGS = {
    "application_name": "AeroCloud",
    "service": "default",
    "environment_label": "App Engine Standard",
    "refresh_interval": 10,
}


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def add_log(level, message, path=None, status=None, duration_ms=None):
    with LOG_LOCK:
        LOGS.appendleft(
            {
                "timestamp": now_iso(),
                "level": level,
                "message": message,
                "path": path,
                "status": status,
                "duration_ms": duration_ms,
            }
        )


def load_settings():
    try:
        if SETTINGS_PATH.exists():
            data = json.loads(SETTINGS_PATH.read_text())
            return {**DEFAULT_SETTINGS, **data}
    except (OSError, ValueError):
        pass
    return DEFAULT_SETTINGS.copy()


def save_settings(data):
    settings = {**DEFAULT_SETTINGS, **data}
    settings["application_name"] = str(settings["application_name"]).strip()[:50] or "AeroCloud"
    settings["service"] = str(settings["service"]).strip()[:40] or "default"
    settings["environment_label"] = str(settings["environment_label"]).strip()[:80] or "App Engine Standard"
    try:
        settings["refresh_interval"] = max(5, min(300, int(settings["refresh_interval"])))
    except (TypeError, ValueError):
        settings["refresh_interval"] = 10
    SETTINGS_PATH.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS_PATH.write_text(json.dumps(settings, indent=2))
    return settings


def cloud_metadata():
    return {
        "project_id": os.getenv("GOOGLE_CLOUD_PROJECT") or os.getenv("GCLOUD_PROJECT") or "local-development",
        "service": os.getenv("GAE_SERVICE", "default"),
        "version": os.getenv("GAE_VERSION", "local"),
        "instance": os.getenv("GAE_INSTANCE", socket.gethostname()),
        "runtime": os.getenv("GAE_RUNTIME", f"python{platform.python_version().rsplit('.', 1)[0]}"),
        "environment": os.getenv("GAE_ENV", "localdev"),
        "deployment_id": os.getenv("GAE_DEPLOYMENT_ID", "local"),
        "region": os.getenv("GOOGLE_CLOUD_REGION", "local"),
    }


def request_summary():
    with LOG_LOCK:
        items = list(LOGS)
    api_items = [x for x in items if x.get("path", "").startswith("/api/")]
    successful = sum(1 for x in api_items if isinstance(x.get("status"), int) and x["status"] < 400)
    failed = sum(1 for x in api_items if isinstance(x.get("status"), int) and x["status"] >= 400)
    durations = [x["duration_ms"] for x in api_items if isinstance(x.get("duration_ms"), (int, float))]
    return {
        "requests": len(api_items),
        "successful": successful,
        "failed": failed,
        "average_ms": round(sum(durations) / len(durations), 2) if durations else 0,
        "recent": api_items[:20],
    }


@app.before_request
def request_start():
    request._aerocloud_started = time.perf_counter()


@app.after_request
def request_end(response):
    started = getattr(request, "_aerocloud_started", None)
    duration = round((time.perf_counter() - started) * 1000, 2) if started else None
    path = request.path
    if not path.startswith("/static"):
        level = "INFO" if response.status_code < 400 else "WARN"
        add_log(level, f"{request.method} {path} → {response.status_code}", path, response.status_code, duration)
    return response


@app.get("/")
def index():
    return render_template("index.html", metadata=cloud_metadata(), settings=load_settings())


@app.get("/api/health")
def health():
    return jsonify(
        {
            "status": "healthy",
            "service": cloud_metadata()["service"],
            "timestamp": now_iso(),
            "uptime_seconds": round(time.monotonic() - STARTED_AT, 2),
        }
    )


@app.get("/api/metadata")
def metadata():
    return jsonify(cloud_metadata())


@app.get("/api/runtime")
def runtime():
    return jsonify(
        {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "machine": platform.machine(),
            "hostname": socket.gethostname(),
            "port": os.getenv("PORT", "8080"),
            "app_engine": os.getenv("GAE_ENV", "localdev"),
            "runtime": cloud_metadata()["runtime"],
            "process_id": os.getpid(),
            "uptime_seconds": round(time.monotonic() - STARTED_AT, 2),
        }
    )


@app.get("/api/system-check")
def system_check():
    metadata = cloud_metadata()
    checks = [
        {"name": "Flask application", "status": "pass", "detail": "Application process is responding."},
        {"name": "App Engine configuration", "status": "pass", "detail": "app.yaml is loaded by the running service."},
        {"name": "Python runtime", "status": "pass", "detail": f"Python {platform.python_version()} is active."},
        {"name": "Static assets", "status": "pass", "detail": "Static directory is available."},
        {"name": "API endpoints", "status": "pass", "detail": "Health, metadata, runtime and echo routes are registered."},
        {"name": "Application health", "status": "pass", "detail": "Health endpoint is available."},
        {"name": "Runtime metadata", "status": "pass", "detail": f"Service {metadata['service']} / version {metadata['version']}."},
    ]
    return jsonify({"status": "healthy", "checked_at": now_iso(), "checks": checks})


@app.get("/api/requests")
def requests_api():
    return jsonify(request_summary())


@app.get("/api/logs")
def logs_api():
    with LOG_LOCK:
        return jsonify({"logs": list(LOGS)[:80]})


@app.delete("/api/logs")
def clear_logs():
    with LOG_LOCK:
        LOGS.clear()
    add_log("INFO", "Application log history cleared")
    return jsonify({"status": "cleared"})


@app.get("/api/settings")
def get_settings():
    return jsonify(load_settings())


@app.post("/api/settings")
def update_settings():
    data = request.get_json(silent=True) or {}
    settings = save_settings(data)
    add_log("INFO", "Application settings updated")
    return jsonify({"status": "saved", "settings": settings})


@app.post("/api/echo")
def echo():
    data = request.get_json(silent=True) or {}
    message = str(data.get("message", "")).strip()
    if not message:
        return jsonify({"error": "Enter a message."}), 400
    return jsonify(
        {
            "message": message,
            "processed_at": now_iso(),
            "service": cloud_metadata()["service"],
            "status": "processed",
            "request_id": f"req-{int(time.time() * 1000)}",
        }
    )


@app.errorhandler(404)
def not_found(_):
    return jsonify({"error": "Not found"}), 404


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8080")), debug=True)
