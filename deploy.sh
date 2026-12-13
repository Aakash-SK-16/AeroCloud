#!/usr/bin/env bash
set -euo pipefail

if ! command -v gcloud >/dev/null 2>&1; then
  echo "gcloud CLI is not installed. Install Google Cloud CLI first."
  exit 1
fi

PROJECT_ID="${1:-$(gcloud config get-value project 2>/dev/null)}"
if [[ -z "$PROJECT_ID" || "$PROJECT_ID" == "(unset)" ]]; then
  echo "Usage: ./deploy.sh YOUR_PROJECT_ID"
  exit 1
fi

gcloud config set project "$PROJECT_ID"
gcloud services enable appengine.googleapis.com cloudbuild.googleapis.com

echo "If App Engine has not been created for this project yet, run:"
echo "  gcloud app create --region=YOUR_REGION"
echo "Then deploy with:"
echo "  gcloud app deploy app.yaml"
echo "  gcloud app browse"
