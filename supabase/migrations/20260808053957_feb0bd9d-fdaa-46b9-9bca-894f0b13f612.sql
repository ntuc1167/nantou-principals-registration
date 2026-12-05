CREATE TABLE public.directory_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  town text,
  unit text NOT NULL,
  tax_id text,
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.directory_members TO anon, authenticated;
GRANT ALL ON public.directory_members TO service_role;
ALTER TABLE public.directory_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "directory public read" ON public.directory_members FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  quota integer,
  sort_order integer NOT NULL DEFAULT 0,
  description text,
  needs_bike_info boolean NOT NULL DEFAULT false,
  needs_water_declaration boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activities TO anon, authenticated;
GRANT ALL ON public.activities TO service_role;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "activities public read" ON public.activities FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "activities public write" ON public.activities FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "activities public insert" ON public.activities FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "activities public delete" ON public.activities FOR DELETE TO anon, authenticated USING (true);

CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_key text NOT NULL,
  category text NOT NULL,
  town text,
  unit text NOT NULL,
  tax_id text,
  name text NOT NULL,
  phone text,
  activity_code text NOT NULL,
  activity_name text NOT NULL,
  plate text,
  height_cm integer,
  need_ebike boolean NOT NULL DEFAULT false,
  water_declared boolean NOT NULL DEFAULT false,
  note text,
  source text NOT NULL DEFAULT 'self',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX registrations_person_key_idx ON public.registrations (person_key);
CREATE INDEX registrations_activity_code_idx ON public.registrations (activity_code);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registrations TO anon, authenticated;
GRANT ALL ON public.registrations TO service_role;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "registrations public all" ON public.registrations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE TABLE public.settings (
  id integer PRIMARY KEY DEFAULT 1,
  is_open boolean NOT NULL DEFAULT true,
  close_at timestamptz,
  announcement text DEFAULT '',
  admin_password text NOT NULL DEFAULT '0823',
  contact_info text NOT NULL DEFAULT '學管科 李沁慧　049-2222106#3075　t05596@gmail.com',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT settings_single_row CHECK (id = 1)
);
GRANT SELECT (id, is_open, close_at, announcement, contact_info, updated_at) ON public.settings TO anon, authenticated;
GRANT UPDATE (is_open, close_at, announcement, contact_info, updated_at) ON public.settings TO anon, authenticated;
GRANT ALL ON public.settings TO service_role;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings public read" ON public.settings FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "settings public update" ON public.settings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER activities_updated_at BEFORE UPDATE ON public.activities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER registrations_updated_at BEFORE UPDATE ON public.registrations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER settings_updated_at BEFORE UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();