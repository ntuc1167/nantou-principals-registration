ALTER TABLE public.directory_members
  DROP CONSTRAINT IF EXISTS directory_members_level_check;

ALTER TABLE public.directory_members
  ADD CONSTRAINT directory_members_level_check
  CHECK (level = ANY (ARRAY['edu'::text, 'high'::text, 'junior'::text, 'elementary'::text, 'special'::text, 'other'::text, 'self'::text]));