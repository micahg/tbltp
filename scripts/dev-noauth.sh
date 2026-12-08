#!/usr/bin/env bash
#
# Run the API and UI locally with auth disabled, storing assets in localstack.
# Safe to re-run. Ctrl-C stops the API and UI; mongo and localstack stay up.
#
# Needs LOCALSTACK_AUTH_TOKEN in the root .env (see .env.example) and an
# `npm install` at the root.
#
# Ports can be overridden with MONGO_PORT, LOCALSTACK_PORT, API_PORT and
# UI_PORT, and the compose project with COMPOSE_PROJECT_NAME. The UI finds the
# API through packages/mui/public/env.json, so edit that if you move API_PORT.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

export MONGO_PORT="${MONGO_PORT:-27017}"
export LOCALSTACK_PORT="${LOCALSTACK_PORT:-4566}"
API_PORT="${API_PORT:-3000}"
UI_PORT="${UI_PORT:-4200}"
BUCKET=tbltp-local

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env - add your LOCALSTACK_AUTH_TOKEN to it and run again." >&2
  exit 1
fi
if grep -q '<your-localstack-auth-token>' .env; then
  echo "Set LOCALSTACK_AUTH_TOKEN in .env and run again." >&2
  exit 1
fi
if [[ ! -d node_modules ]]; then
  echo "Dependencies are missing - run 'npm install' first." >&2
  exit 1
fi

compose() { docker compose -f compose.dev.yaml "$@"; }
awslocal() { compose exec -T localstack awslocal "$@"; }

compose up -d

echo "Waiting for localstack..."
for attempt in {1..60}; do
  awslocal s3 ls >/dev/null 2>&1 && break
  if ((attempt == 60)); then
    echo "localstack did not start; check 'docker compose -f compose.dev.yaml logs localstack'" >&2
    exit 1
  fi
  sleep 1
done

# localstack state is in-memory, so (re)create everything on each run
awslocal s3api head-bucket --bucket "$BUCKET" >/dev/null 2>&1 ||
  awslocal s3 mb "s3://$BUCKET"

# the browser uploads and downloads straight to the bucket
awslocal s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration \
  '{"CORSRules":[{"AllowedOrigins":["http://localhost:'"$UI_PORT"'"],"AllowedMethods":["GET","PUT","HEAD"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}'

awslocal s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" \
  --lifecycle-configuration \
  '{"Rules":[{"ID":"expire-staged-uploads","Filter":{"Prefix":"uploads/"},"Status":"Enabled","Expiration":{"Days":1}}]}' \
  >/dev/null

(cd packages/api && npm run build)

# these take precedence over anything in packages/api/.env
export DISABLE_AUTH=true
export PORT="$API_PORT"
export UI_URL="http://localhost:$UI_PORT"
export MONGO_URL="mongodb://localhost:$MONGO_PORT/tbltp"
export STORAGE_PROVIDER=s3
export STORAGE_S3_ENDPOINT="http://127.0.0.1:$LOCALSTACK_PORT"
export STORAGE_S3_BUCKET="$BUCKET"
export STORAGE_S3_ACCESS_KEY_ID=test
export STORAGE_S3_SECRET_ACCESS_KEY=test
export STORAGE_S3_REGION=us-east-1
export STORAGE_S3_FORCE_PATH_STYLE=true

# stop both servers on Ctrl-C, or when either one exits
pids=()
cleanup() {
  kill "${pids[@]}" 2>/dev/null || true
  # the API's shutdown handler leaves its HTTP server open, so it never exits
  sleep 2
  kill -9 "${pids[@]}" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM

(cd packages/api && exec node --env-file-if-exists=.env server.js) &
pids+=($!)
(cd packages/mui && exec ../../node_modules/.bin/vite --port "$UI_PORT" --strictPort) &
pids+=($!)

echo "Editor: http://localhost:$UI_PORT/edit  Display: http://localhost:$UI_PORT/display"
wait -n
