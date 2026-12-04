-- PostgreSQL table privileges are separate from row-level security policies.
-- The service role is used only by server-side Vercel APIs.
GRANT SELECT, INSERT, UPDATE ON TABLE public.inquiries TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.availability_settings TO service_role;

-- Availability settings are intentionally public-read under the existing RLS policy.
GRANT SELECT ON TABLE public.availability_settings TO anon, authenticated;
