# AeroCloud — GAE Launcher

This project is designed for the App Engine local development / GAE Launcher task.

## Start

```bash
chmod +x launcher/GAE_Launcher.command
./launcher/GAE_Launcher.command
```

The launcher detects the Google Cloud SDK App Engine development server and selects Python 3.12 when available.

Open the actual application:

```text
http://localhost:8080
```

The App Engine SDK admin console is separate:

```text
http://localhost:8000
```

## What AeroCloud provides

AeroCloud is an interactive **Cloud Web Application Management & Operations Center**. Its controls call real Flask endpoints in the running App Engine application.

- Refresh Environment
- Run Full System Check
- Test API
- View Live Runtime
- API Playground
- Live Request Monitor
- System Diagnostics
- Local Application Settings
- Application Logs
- Local App Engine / cloud deployment status

It intentionally does not pretend to create or manage billable Google Cloud resources when no billing/permissions are available.

## Why Python 3.12

The legacy App Engine development server bundled with the Google Cloud SDK imports the Python `cgi` module. Python 3.13 removed that module. Python 3.12 is therefore used for the local legacy development server.

Install it on Apple Silicon macOS with:

```bash
brew install python@3.12
```

## Trademark

AeroCloud™ Developed by Aakash SK
