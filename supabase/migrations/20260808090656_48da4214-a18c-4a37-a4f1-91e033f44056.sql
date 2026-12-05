CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE public.settings ADD COLUMN IF NOT EXISTS admin_password_hash text;

UPDATE public.settings
SET admin_password_hash = extensions.crypt(COALESCE(admin_password, '0823'), extensions.gen_salt('bf'))
WHERE admin_password_hash IS NULL;

ALTER TABLE public.settings DROP COLUMN IF EXISTS admin_password;

ALTER TABLE public.settings
  ALTER COLUMN admin_password_hash SET DEFAULT extensions.crypt('0823', extensions.gen_salt('bf'));

CREATE OR REPLACE FUNCTION public.verify_admin_password(_password text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.settings
    WHERE id = 1
      AND admin_password_hash IS NOT NULL
      AND admin_password_hash = extensions.crypt(_password, admin_password_hash)
  )
$$;

REVOKE ALL ON FUNCTION public.verify_admin_password(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_admin_password(text) TO service_role;
