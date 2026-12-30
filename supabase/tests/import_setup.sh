#!/usr/bin/env bash
# A fresh "ops" database with every migration through the import, for
# import_test.sh and the import rehearsal. Never against a real project.
set -euo pipefail
cd "$(dirname "$0")/../.."
psql -q -v ON_ERROR_STOP=1 -d postgres -f supabase/tests/ops_stub_schema.sql >/dev/null
# Columns of the live tables that the stand-in leaves out and the import uses.
psql -q -v ON_ERROR_STOP=1 -d ops >/dev/null <<'SQL'
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS pickup_area text;
ALTER TABLE public.drivers ADD COLUMN IF NOT EXISTS email text, ADD COLUMN IF NOT EXISTS cnic text, ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.coasters ADD COLUMN IF NOT EXISTS vehicle_type text NOT NULL DEFAULT 'van', ADD COLUMN IF NOT EXISTS maintenance_status text NOT NULL DEFAULT 'active', ADD COLUMN IF NOT EXISTS default_route_id uuid;
ALTER TABLE public.pickup_points ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS latitude numeric, ADD COLUMN IF NOT EXISTS longitude numeric;
CREATE TABLE IF NOT EXISTS public.admin_activity_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), admin_id uuid, action text NOT NULL, details jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.push_subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, endpoint text);
SQL
for file in supabase/migrations/*.sql; do
  name=$(basename "$file" .sql)
  # The stand-in already covers what came before, and what these set up.
  [[ "$name" < 20261127030000 || "$name" == 20261209* ]] && continue
  psql -q -v ON_ERROR_STOP=1 -d ops -f "$file" >/dev/null 2>"/tmp/ee_import_setup_$$" || { echo "FAILED $name"; cat "/tmp/ee_import_setup_$$"; rm -f "/tmp/ee_import_setup_$$"; exit 1; }
done
rm -f "/tmp/ee_import_setup_$$"
