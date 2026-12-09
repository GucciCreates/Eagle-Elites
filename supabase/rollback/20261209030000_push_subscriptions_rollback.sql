-- Undo 20261209030000_push_subscriptions.sql. Phones stop getting push trip
-- alerts; WhatsApp updates are unaffected.
DROP TABLE IF EXISTS public.push_subscriptions;
