
-- =========================
-- 1. event_settings
-- =========================
CREATE TABLE public.event_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_title text NOT NULL,
  academic_term text,
  event_date_text text,
  venue text,
  address text,
  registration_open boolean NOT NULL DEFAULT true,
  deadline timestamptz,
  organizer text,
  executor text,
  coorganizer text,
  contact_unit text,
  contact_name text,
  contact_mobile text,
  contact_tel text,
  contact_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.event_settings TO anon, authenticated;
GRANT ALL ON public.event_settings TO service_role;
ALTER TABLE public.event_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "event_settings public read" ON public.event_settings FOR SELECT USING (true);

-- =========================
-- 2. directory_members
-- =========================
CREATE TABLE public.directory_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  township text NOT NULL,
  directory_town text,
  category text NOT NULL,
  organization text NOT NULL,
  name text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  gender text CHECK (gender IN ('M','F')),
  phone varchar(10),
  email text,
  level text NOT NULL CHECK (level IN ('edu','high','junior','elementary','special','other')),
  source text NOT NULL,
  locked_org boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX directory_members_unique_key
  ON public.directory_members (township, organization, name, source);
CREATE INDEX directory_members_level_idx ON public.directory_members (level);
CREATE INDEX directory_members_township_idx ON public.directory_members (township);
GRANT SELECT ON public.directory_members TO anon, authenticated;
GRANT ALL ON public.directory_members TO service_role;
ALTER TABLE public.directory_members ENABLE ROW LEVEL SECURITY;
-- 公開唯讀（前台通訊錄查詢；手機在 API 層遮罩）
CREATE POLICY "directory public read" ON public.directory_members FOR SELECT USING (true);

-- =========================
-- 3. registrations
-- =========================
CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL UNIQUE REFERENCES public.directory_members(id) ON DELETE CASCADE,
  phone varchar(10) NOT NULL,
  gender text NOT NULL CHECK (gender IN ('M','F')),
  meal text NOT NULL CHECK (meal IN ('葷','素')),
  stay_mode text NOT NULL CHECK (stay_mode IN ('pool','invite','single','none','paired')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registrations TO anon, authenticated;
GRANT ALL ON public.registrations TO service_role;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
-- 公開讀取（顯示報名/住宿狀態列表）；階段 2 會加上以 RPC 為主的寫入控制
CREATE POLICY "registrations public read" ON public.registrations FOR SELECT USING (true);
CREATE POLICY "registrations public insert" ON public.registrations FOR INSERT WITH CHECK (true);
CREATE POLICY "registrations public update" ON public.registrations FOR UPDATE USING (true);
CREATE POLICY "registrations public delete" ON public.registrations FOR DELETE USING (true);

-- =========================
-- 4. room_invitations
-- =========================
CREATE TABLE public.room_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_member_id uuid NOT NULL REFERENCES public.directory_members(id) ON DELETE CASCADE,
  target_member_id uuid NOT NULL REFERENCES public.directory_members(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending','accepted_draft','accepted','declined','expired','cancelled','superseded')),
  target_registered_at_create boolean NOT NULL DEFAULT false,
  cross_gender boolean NOT NULL DEFAULT false,
  inviter_cross_note text,
  accept_cross_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  expires_at timestamptz,
  cancel_reason text,
  CHECK (inviter_member_id <> target_member_id)
);
CREATE INDEX room_invitations_inviter_idx ON public.room_invitations (inviter_member_id, status);
CREATE INDEX room_invitations_target_idx ON public.room_invitations (target_member_id, status);
GRANT SELECT, INSERT, UPDATE ON public.room_invitations TO anon, authenticated;
GRANT ALL ON public.room_invitations TO service_role;
ALTER TABLE public.room_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "invitations public read" ON public.room_invitations FOR SELECT USING (true);
CREATE POLICY "invitations public insert" ON public.room_invitations FOR INSERT WITH CHECK (true);
CREATE POLICY "invitations public update" ON public.room_invitations FOR UPDATE USING (true);

-- =========================
-- 5. room_assignments
-- =========================
CREATE TABLE public.room_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_a_id uuid NOT NULL REFERENCES public.directory_members(id) ON DELETE CASCADE,
  member_b_id uuid NOT NULL REFERENCES public.directory_members(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('manual_accept','smart')),
  cross_gender boolean NOT NULL DEFAULT false,
  cross_note text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  released_by text,
  CHECK (member_a_id <> member_b_id)
);
CREATE INDEX room_assignments_a_idx ON public.room_assignments (member_a_id) WHERE active;
CREATE INDEX room_assignments_b_idx ON public.room_assignments (member_b_id) WHERE active;
GRANT SELECT, INSERT, UPDATE ON public.room_assignments TO anon, authenticated;
GRANT ALL ON public.room_assignments TO service_role;
ALTER TABLE public.room_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "assignments public read" ON public.room_assignments FOR SELECT USING (true);
CREATE POLICY "assignments public insert" ON public.room_assignments FOR INSERT WITH CHECK (true);
CREATE POLICY "assignments public update" ON public.room_assignments FOR UPDATE USING (true);

-- =========================
-- 6. registration_drafts
-- =========================
CREATE TABLE public.registration_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registration_drafts TO authenticated;
GRANT ALL ON public.registration_drafts TO service_role;
ALTER TABLE public.registration_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "drafts own" ON public.registration_drafts
  FOR ALL USING (auth.uid() = owner_user_id) WITH CHECK (auth.uid() = owner_user_id);

-- =========================
-- updated_at trigger
-- =========================
CREATE OR REPLACE FUNCTION public.tg_set_updated_at()
RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER trg_event_settings_updated BEFORE UPDATE ON public.event_settings
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_directory_updated BEFORE UPDATE ON public.directory_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_registrations_updated BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER trg_drafts_updated BEFORE UPDATE ON public.registration_drafts
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- =========================
-- 初始 event_settings
-- =========================
INSERT INTO public.event_settings (
  event_title, academic_term, event_date_text, venue, address,
  registration_open, deadline,
  organizer, executor, coorganizer,
  contact_unit, contact_name, contact_mobile, contact_tel, contact_email
) VALUES (
  '115學年度第一學期校長會議',
  '南投縣 115學年度 第一學期',
  '115年9月3日（四）－9月4日（五）',
  '日月潭力麗溫德姆',
  '南投縣魚池鄉中正路312號',
  true,
  '2026-08-31 23:59:00+08',
  '南投縣政府',
  '南投縣新興國民小學',
  '水里鄉各國民小學',
  '學管科',
  '李沁慧 候用校長',
  '0937480805',
  '049-2231730',
  't05596@gmail.com'
);
