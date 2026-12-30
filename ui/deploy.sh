#!/bin/bash
set -e

cd "$(dirname "$0")"
COMMIT_SHA=$(git rev-parse HEAD)
export COMMIT_SHA

# Build and recreate only the UI service.
docker compose build --no-cache --build-arg "COMMIT_SHA=$COMMIT_SHA" ui
docker compose up -d --force-recreate ui
