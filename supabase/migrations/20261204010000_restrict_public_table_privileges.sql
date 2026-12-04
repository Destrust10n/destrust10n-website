-- Remove broad default privileges from public API roles and keep server access minimal.
REVOKE ALL PRIVILEGES ON TABLE public.inquiries FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.availability_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.inquiries FROM service_role;
REVOKE ALL PRIVILEGES ON TABLE public.availability_settings FROM service_role;

-- Contact storage and inbox access stay server-side.
GRANT SELECT, INSERT, UPDATE ON TABLE public.inquiries TO service_role;

-- The site reads public availability; only the server can change it.
GRANT SELECT, UPDATE ON TABLE public.availability_settings TO service_role;
GRANT SELECT ON TABLE public.availability_settings TO anon, authenticated;
