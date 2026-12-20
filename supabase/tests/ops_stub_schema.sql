-- Minimal stand-in for the live schema, enough to test the ops migrations.
-- Never run this against a real project: it drops and recreates a database named "ops".
DROP DATABASE IF EXISTS ops;
CREATE DATABASE ops;
\c ops
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated, anon, service_role;

CREATE TABLE public.admin_users (id uuid PRIMARY KEY);
CREATE TABLE public.routes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, price int, seat_capacity int);
CREATE TABLE public.pickup_points (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, route_id uuid);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, institution text, cnic_last4 text, phone text, role text DEFAULT 'student', user_type text DEFAULT 'student', status text DEFAULT 'active', pickup_point_id uuid, route_id uuid, departure_group_id uuid, fee_status text DEFAULT 'unpaid', wants_ac boolean NOT NULL DEFAULT false,
  created_at timestamp DEFAULT now(), coaster_number text, driver_name text, driver_contact text, applied_at timestamp, approved_at timestamp, rejected_reason text,
  payment_transaction_id text, payment_proof_url text, requested_route_id uuid, amount_due int, payment_reference text, guardian_name text, guardian_phone text,
  guardian_relation text, student_id_card_path text, rejection_code text, waitlisted boolean NOT NULL DEFAULT false, resubmission_count int NOT NULL DEFAULT 0, fee_due_date date);
CREATE FUNCTION public.new_payment_reference() RETURNS text LANGUAGE sql VOLATILE AS $$ SELECT 'EE-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)) $$;
CREATE TABLE public.coasters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), coaster_number text, seat_capacity int NOT NULL DEFAULT 28);
CREATE TABLE public.drivers (id uuid PRIMARY KEY, full_name text, active boolean DEFAULT true, usual_vehicle_id uuid, phone text);
CREATE TABLE public.daily_assignments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid, assignment_date date, driver_id uuid, coaster_id uuid, attendance_status text, driver_name text, driver_contact text, route_id uuid, created_at timestamptz DEFAULT now(), seat_confirmed boolean DEFAULT false, confirmed_at timestamptz, attendance_marked_by uuid, attendance_marked_at timestamptz, UNIQUE (student_id, assignment_date));
CREATE TABLE public.weekly_schedules (student_id uuid, week_start date, day_of_week text, pickup_point_id uuid, morning_departure time NOT NULL, evening_departure time NOT NULL,
  id uuid DEFAULT gen_random_uuid(), change_count int DEFAULT 0, last_changed_at timestamptz, UNIQUE (student_id, week_start, day_of_week));
CREATE TABLE public.holidays (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date, reason text);
CREATE TABLE public.app_settings (key text PRIMARY KEY, value jsonb NOT NULL DEFAULT '{}');
CREATE TABLE public.fee_payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid, fee_month date, amount int, recorded_at timestamptz DEFAULT now(), recorded_by uuid, UNIQUE (student_id, fee_month));
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text);
CREATE TABLE public.departure_slots (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.departure_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), university text, department text, active boolean DEFAULT true);
CREATE TABLE public.pickup_zones (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, sort_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true);
CREATE TABLE public.time_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL, time_value time NOT NULL, label text, group_id uuid, sort_order int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true);

CREATE FUNCTION public.is_privileged() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.admin_users WHERE id = auth.uid()) OR (auth.uid() IS NULL AND session_user = 'postgres') $$;
CREATE FUNCTION public.is_active_driver(p uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.drivers WHERE id = p AND active) $$;

-- The live trip guard (drivers change attendance only; students nothing but seat confirmation).
CREATE OR REPLACE FUNCTION public.daily_assignments_guard_update()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_privileged() THEN RETURN NEW; END IF;
  IF public.is_active_driver(auth.uid()) THEN
    IF OLD.driver_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'You can only record attendance for your assigned trips.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.id := OLD.id;
    NEW.student_id := OLD.student_id;
    NEW.coaster_id := OLD.coaster_id;
    NEW.driver_name := OLD.driver_name;
    NEW.driver_contact := OLD.driver_contact;
    NEW.driver_id := OLD.driver_id;
    NEW.route_id := OLD.route_id;
    NEW.assignment_date := OLD.assignment_date;
    NEW.created_at := OLD.created_at;
    NEW.seat_confirmed := OLD.seat_confirmed;
    NEW.confirmed_at := OLD.confirmed_at;
    NEW.attendance_marked_by := auth.uid();
    NEW.attendance_marked_at := NOW();
    RETURN NEW;
  END IF;
  NEW.id := OLD.id;
  NEW.student_id := OLD.student_id;
  NEW.coaster_id := OLD.coaster_id;
  NEW.driver_name := OLD.driver_name;
  NEW.driver_contact := OLD.driver_contact;
  NEW.driver_id := OLD.driver_id;
  NEW.route_id := OLD.route_id;
  NEW.assignment_date := OLD.assignment_date;
  NEW.created_at := OLD.created_at;
  NEW.attendance_status := OLD.attendance_status;
  NEW.attendance_marked_at := OLD.attendance_marked_at;
  NEW.attendance_marked_by := OLD.attendance_marked_by;
  RETURN NEW;
END;
$$;
CREATE TRIGGER daily_assignments_guard_update BEFORE UPDATE ON public.daily_assignments FOR EACH ROW EXECUTE FUNCTION public.daily_assignments_guard_update();

-- Existing broad policies, roughly as live: admins all, students own rows.
ALTER TABLE public.daily_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.daily_assignments FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged());
CREATE POLICY s ON public.daily_assignments FOR SELECT TO authenticated USING (student_id = auth.uid() OR driver_id = auth.uid());
CREATE POLICY st ON public.daily_assignments FOR UPDATE TO authenticated USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
CREATE POLICY d ON public.daily_assignments FOR UPDATE TO authenticated USING (driver_id = auth.uid() AND public.is_active_driver(auth.uid())) WITH CHECK (driver_id = auth.uid() AND public.is_active_driver(auth.uid()));
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.fee_payments FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged());
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.holidays FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged());
ALTER TABLE public.weekly_schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.weekly_schedules FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged());
CREATE POLICY r ON public.weekly_schedules FOR SELECT TO authenticated USING (student_id = auth.uid());
CREATE POLICY i ON public.weekly_schedules FOR INSERT TO authenticated WITH CHECK (student_id = auth.uid());
CREATE POLICY u ON public.weekly_schedules FOR UPDATE TO authenticated USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY a ON public.admin_users FOR ALL TO authenticated USING (public.is_privileged()) WITH CHECK (public.is_privileged());
GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, service_role;

-- Sample people.
INSERT INTO public.admin_users VALUES ('a0000000-0000-0000-0000-000000000001'), ('a0000000-0000-0000-0000-000000000002'), ('a0000000-0000-0000-0000-000000000003');
INSERT INTO public.coasters (id, coaster_number) VALUES ('c0000000-0000-0000-0000-000000000001', 'EE-12');
INSERT INTO public.drivers VALUES ('d0000000-0000-0000-0000-000000000001', 'Driver One', true, 'c0000000-0000-0000-0000-000000000001'),
  ('d0000000-0000-0000-0000-000000000002', 'Driver Two', true, null);
INSERT INTO public.pickup_points (id, name) VALUES ('90000000-0000-0000-0000-000000000001', 'B-17 MultiGardens'), ('90000000-0000-0000-0000-000000000002', 'Saddar');
INSERT INTO public.profiles (id, full_name, institution, cnic_last4, pickup_point_id, phone) VALUES
  ('50000000-0000-0000-0000-000000000001', 'Student One', 'NUST', '1234', '90000000-0000-0000-0000-000000000002', '03000000001'),
  ('50000000-0000-0000-0000-000000000002', 'Student Two', 'FAST', '5678', null, '03000000002'),
  ('50000000-0000-0000-0000-000000000003', 'Student Three', 'NDU', '9012', null, '03000000003');
INSERT INTO public.fee_payments (student_id, fee_month, amount) VALUES ('50000000-0000-0000-0000-000000000001', '2026-11-01', 9500);
