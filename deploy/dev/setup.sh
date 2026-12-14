#!/bin/bash
# Sets up (or brings back up) the local dev environment (2026-12-14):
# Postgres and Garage in Docker (deploy/dev/compose.yaml), backend/.env.dev
# and frontend/.env.dev, the images bucket and its key, and the migrations.
# Safe to run again: it only creates what is missing.
#
# Needs Docker (Docker Desktop on Windows) and the backend venv. Run from
# Git Bash: bash deploy/dev/setup.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
backend_env="$repo/backend/.env.dev"
frontend_env="$repo/frontend/.env.dev"
bucket=document-images
key_name=exlibris-dev

compose_file="$here/compose.yaml"
command -v cygpath >/dev/null && compose_file="$(cygpath -m "$compose_file")"
compose() { docker compose -f "$compose_file" "$@"; }
# MSYS_NO_PATHCONV: Git Bash would turn `/garage` (a path inside the
# container) into C:/Program Files/Git/garage. No effect elsewhere.
garage() { (export MSYS_NO_PATHCONV=1; compose exec -T garage /garage "$@" 2>/dev/null); }

# Sets KEY=value in a file, replacing an earlier value.
set_env() {
  local file="$1" key="$2" value="$3"
  sed -i "/^$key=/d" "$file"
  printf '%s=%s\n' "$key" "$value" >> "$file"
}

echo "== 1. Env files"
if [ ! -f "$backend_env" ] || ! grep -q '^AUTH_TOKEN_SECRET=.\{32,\}' "$backend_env"; then
  [ ! -f "$backend_env" ] || cp "$backend_env" "$backend_env.bak-$(date +%Y%m%d-%H%M%S)"
  cat > "$backend_env" <<EOF
# Local dev environment (deploy/dev/setup.sh). Read ONLY through
# deploy/dev/with-dev-env.sh, which never loads backend/.env (production).
DATABASE_URL=postgresql+asyncpg://postgres:postgres@127.0.0.1:5432/exlibris_dev
CORS_ORIGINS=http://localhost:5173
API_PUBLIC_URL=http://localhost:8000
API_DOCS_ENABLED=true
AUTH_TOKEN_SECRET=$(openssl rand -base64 48 | tr -d '\n')
STORAGE_BUCKET=$bucket
# Sign-in: an OAuth app per provider with the callback
# http://localhost:8000/auth/<provider>/callback (a provider with no client
# id is not offered). Fill these in by hand.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
# Optional, blank calls Openverse anonymously.
OPENVERSE_CLIENT_ID=
OPENVERSE_CLIENT_SECRET=
EOF
  echo "wrote backend/.env.dev"
fi
if [ ! -f "$frontend_env" ] || grep -q 'SUPABASE' "$frontend_env"; then
  [ ! -f "$frontend_env" ] || cp "$frontend_env" "$frontend_env.bak-$(date +%Y%m%d-%H%M%S)"
  cat > "$frontend_env" <<EOF
# Local dev environment: npx vite --mode dev (deploy/dev/setup.sh).
VITE_API_BASE_URL=http://localhost:8000
EOF
  echo "wrote frontend/.env.dev"
fi

echo "== 2. Postgres and Garage"
command -v docker >/dev/null || { echo "Docker is not installed or not on PATH" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is not running: start Docker Desktop" >&2; exit 1; }
if [ ! -f "$here/garage.env" ]; then
  (umask 077 && echo "GARAGE_RPC_SECRET=$(openssl rand -hex 32)" > "$here/garage.env")
fi
compose up -d --wait db
compose up -d garage
for _ in $(seq 1 20); do
  garage status >/dev/null && break
  sleep 2
done
garage status >/dev/null || { echo "Garage did not start: docker compose -f deploy/dev/compose.yaml logs garage" >&2; exit 1; }

echo "== 3. Images bucket and key"
if ! garage layout show | grep -q "Current cluster layout version: [1-9]"; then
  node="$(garage node id -q | cut -d@ -f1)"
  garage layout assign -z dev -c 2G "$node" >/dev/null
  garage layout apply --version 1 >/dev/null
fi
garage bucket info "$bucket" >/dev/null || garage bucket create "$bucket" >/dev/null
if ! grep -q '^S3_ACCESS_KEY_ID=.' "$backend_env"; then
  garage key info "$key_name" >/dev/null || garage key create "$key_name" >/dev/null
  garage bucket allow --read --write "$bucket" --key "$key_name" >/dev/null
  key_id="$(garage key info "$key_name" --key-id | tr -d '\r')"
  secret="$(garage key info "$key_name" --secret-key | tr -d '\r')"
  [ -n "$key_id" ] && [ -n "$secret" ] || { echo "could not read the Garage key" >&2; exit 1; }
  set_env "$backend_env" S3_ENDPOINT http://localhost:3900
  set_env "$backend_env" S3_PUBLIC_URL http://localhost:3900
  set_env "$backend_env" S3_ACCESS_KEY_ID "$key_id"
  set_env "$backend_env" S3_SECRET_ACCESS_KEY "$secret"
  echo "key $key_id added to backend/.env.dev"
fi

echo "== 4. Migrations"
"$here/with-dev-env.sh" migrate upgrade head
"$here/with-dev-env.sh" migrate current

echo "done. Start the API with: bash deploy/dev/with-dev-env.sh api"
echo "and the frontend with:  (cd frontend && npx vite --mode dev --port 5173 --strictPort)"
