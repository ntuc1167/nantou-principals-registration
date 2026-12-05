-- activities: public read only, no public writes
DROP POLICY IF EXISTS "activities public insert" ON public.activities;
DROP POLICY IF EXISTS "activities public write" ON public.activities;
DROP POLICY IF EXISTS "activities public delete" ON public.activities;
REVOKE INSERT, UPDATE, DELETE ON public.activities FROM anon, authenticated;
GRANT SELECT ON public.activities TO anon, authenticated;
GRANT ALL ON public.activities TO service_role;

-- directory_members: no direct client access
DROP POLICY IF EXISTS "directory public read" ON public.directory_members;
REVOKE ALL ON public.directory_members FROM anon, authenticated;
GRANT ALL ON public.directory_members TO service_role;

-- registrations: no direct client access (server functions only)
DROP POLICY IF EXISTS "registrations public all" ON public.registrations;
REVOKE ALL ON public.registrations FROM anon, authenticated;
GRANT ALL ON public.registrations TO service_role;

-- settings: no direct client access, admin_password never reachable
DROP POLICY IF EXISTS "settings public read" ON public.settings;
DROP POLICY IF EXISTS "settings public update" ON public.settings;
REVOKE ALL ON public.settings FROM anon, authenticated;
GRANT ALL ON public.settings TO service_role;