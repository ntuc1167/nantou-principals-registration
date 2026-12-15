CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.verify_admin_password(pw text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  h text;
BEGIN
  SELECT password_hash INTO h FROM public.admin_credentials WHERE id = 1;
  IF h IS NULL THEN RETURN false; END IF;
  -- Support both bcrypt hashes and plain text (for the simple shared password)
  IF h LIKE '$2%' THEN
    RETURN extensions.crypt(pw, h) = h;
  ELSE
    RETURN pw = h;
  END IF;
END;
$$;

-- Reset the shared admin password to plain "CHANGE_ME_ADMIN_PASSWORD"
UPDATE public.admin_credentials SET password_hash = 'CHANGE_ME_ADMIN_PASSWORD' WHERE id = 1;
INSERT INTO public.admin_credentials (id, password_hash)
  SELECT 1, 'CHANGE_ME_ADMIN_PASSWORD' WHERE NOT EXISTS (SELECT 1 FROM public.admin_credentials WHERE id = 1);
