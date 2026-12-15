CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.admin_credentials (
  id int PRIMARY KEY DEFAULT 1,
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_credentials_singleton CHECK (id = 1)
);

GRANT SELECT ON public.admin_credentials TO service_role;
GRANT ALL ON public.admin_credentials TO service_role;
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "service only" ON public.admin_credentials FOR ALL TO service_role USING (true) WITH CHECK (true);

INSERT INTO public.admin_credentials (id, password_hash)
VALUES (1, crypt('CHANGE_ME_ADMIN_PASSWORD', gen_salt('bf', 10)))
ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now();

CREATE OR REPLACE FUNCTION public.verify_admin_password(pw text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  h text;
BEGIN
  SELECT password_hash INTO h FROM public.admin_credentials WHERE id = 1;
  IF h IS NULL THEN RETURN false; END IF;
  RETURN crypt(pw, h) = h;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_admin_password(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_admin_password(text) TO anon, authenticated;
