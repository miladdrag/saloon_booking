#!/bin/sh
set -e

# Fail fast if required secrets aren't set in production
if [ -z "$JWT_SECRET" ] || [ -z "$JWT_REFRESH_SECRET" ]; then
  echo "[FATAL] JWT_SECRET و JWT_REFRESH_SECRET باید در فایل .env تنظیم بشن"
  exit 1
fi

# Initialize DB schema (idempotent — uses IF NOT EXISTS)
node src/scripts/init-db.js

# Create admin user if it doesn't exist (idempotent)
node src/scripts/create-admin.js

exec "$@"
