DROP POLICY IF EXISTS "activities public read" ON public.activities;
REVOKE ALL ON public.activities FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.public_activity_counts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_admin_password(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_activity_counts() TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_admin_password(text) TO service_role;
GRANT ALL ON public.activities TO service_role;