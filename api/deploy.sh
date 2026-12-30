#!/bin/bash
set -e

cd "$(dirname "$0")"
COMMIT_SHA=$(git rev-parse HEAD)
export COMMIT_SHA

# Build and recreate only the API service.
docker compose build --no-cache api
docker compose up -d --force-recreate api
