#!/bin/sh
# Builds nest-quest-setup.sql (the one file to paste into Supabase) from schema.sql.
# Run from this folder after changing schema.sql:  sh build.sh
set -e
cd "$(dirname "$0")"
{
  cat header.sql
  echo
  cat schema.sql
  echo
  cat household.sql
} > nest-quest-setup.sql
echo "Wrote nest-quest-setup.sql"
