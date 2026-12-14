
-- Allow 'smart' source on room_assignments
ALTER TABLE public.room_assignments DROP CONSTRAINT IF EXISTS room_assignments_source_check;
ALTER TABLE public.room_assignments ADD CONSTRAINT room_assignments_source_check
  CHECK (source IN ('invitation','smart','admin','manual'));

-- Public notice: minimal fields only for pending invitations targeting this member
CREATE OR REPLACE FUNCTION public.get_pending_invitations_for_member(p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF p_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'invitations', '[]'::jsonb);
  END IF;
  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at ASC), '[]'::jsonb) INTO result FROM (
    SELECT iv.id, iv.inviter_member_id, iv.cross_gender, iv.created_at,
           dm.name AS inviter_name, dm.organization AS inviter_organization,
           dm.title AS inviter_title, dm.township AS inviter_township,
           dm.gender AS inviter_gender
      FROM public.room_invitations iv
      JOIN public.directory_members dm ON dm.id = iv.inviter_member_id
     WHERE iv.target_member_id = p_member_id AND iv.status = 'pending'
  ) t;
  RETURN jsonb_build_object('ok', true, 'invitations', result);
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_pending_invitations_for_member(uuid) TO anon, authenticated;

-- Internal accept core (shared by submit_registration + respond_room_invitation).
-- Does NOT check caller phone; callers must gate that.
CREATE OR REPLACE FUNCTION public._accept_invitation_core(p_iv_id uuid, p_cross_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
  target_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  inviter_dir public.directory_members%ROWTYPE;
  new_room_no integer;
  paired_conflict boolean;
  is_cross_now boolean;
BEGIN
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;
  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'target_not_registered'); END IF;
  SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'inviter_not_registered'); END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.room_assignments ra
     WHERE ra.active = true
       AND ((ra.member_a_id IN (iv.inviter_member_id, iv.target_member_id)
             AND ra.member_b_id NOT IN (iv.inviter_member_id, iv.target_member_id))
         OR (ra.member_b_id IN (iv.inviter_member_id, iv.target_member_id)
             AND ra.member_a_id NOT IN (iv.inviter_member_id, iv.target_member_id)))
  ) INTO paired_conflict;
  IF paired_conflict THEN
    UPDATE public.room_invitations
      SET status = 'cancelled', cancel_reason = 'already_paired', responded_at = now()
      WHERE id = p_iv_id;
    RETURN jsonb_build_object('ok', false, 'error', 'already_paired');
  END IF;

  SELECT * INTO target_dir FROM public.directory_members WHERE id = iv.target_member_id;
  SELECT * INTO inviter_dir FROM public.directory_members WHERE id = iv.inviter_member_id;
  is_cross_now := (target_dir.gender IS NOT NULL AND inviter_dir.gender IS NOT NULL
                   AND target_dir.gender <> inviter_dir.gender);
  IF is_cross_now AND (p_cross_note IS NULL OR length(trim(p_cross_note)) < 2) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'cross_gender_requires_consent');
  END IF;

  UPDATE public.room_invitations
    SET status='accepted', responded_at=now(), accept_cross_note=p_cross_note, cross_gender=is_cross_now
    WHERE id = p_iv_id;

  UPDATE public.room_invitations
    SET status='cancelled', cancel_reason='superseded'
    WHERE id <> p_iv_id AND status IN ('pending','accepted_draft')
      AND (inviter_member_id IN (iv.inviter_member_id, iv.target_member_id)
        OR target_member_id  IN (iv.inviter_member_id, iv.target_member_id));

  UPDATE public.room_assignments
    SET active=false, released_at=now(), released_by='superseded'
    WHERE active=true
      AND (member_a_id IN (iv.inviter_member_id, iv.target_member_id)
        OR member_b_id IN (iv.inviter_member_id, iv.target_member_id));

  new_room_no := nextval('public.room_no_seq');
  INSERT INTO public.room_assignments (member_a_id, member_b_id, source, cross_gender, cross_note, active, room_no)
    VALUES (iv.inviter_member_id, iv.target_member_id, 'invitation', is_cross_now, p_cross_note, true, new_room_no);
  UPDATE public.registrations SET stay_mode='paired'
    WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);

  RETURN jsonb_build_object('ok', true, 'status', 'paired', 'room_no', new_room_no, 'cross_gender', is_cross_now);
END;
$$;
REVOKE EXECUTE ON FUNCTION public._accept_invitation_core(uuid, text) FROM PUBLIC, anon, authenticated;

-- Refactor respond_room_invitation to reuse the core
CREATE OR REPLACE FUNCTION public.respond_room_invitation(p_iv_id uuid, caller_phone text, action text, cross_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
  target_reg public.registrations%ROWTYPE;
BEGIN
  IF action NOT IN ('accept','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_action');
  END IF;
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;
  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'must_register_first'); END IF;
  IF target_reg.phone IS DISTINCT FROM caller_phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;
  IF action = 'reject' THEN
    UPDATE public.room_invitations SET status='rejected', responded_at=now(), accept_cross_note=cross_note WHERE id=p_iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;
  RETURN public._accept_invitation_core(p_iv_id, cross_note);
END;
$$;

-- Replace submit_registration overloads with a single canonical signature
DROP FUNCTION IF EXISTS public.submit_registration(uuid,text,text,text,text,text,text,text,uuid,boolean,text);
DROP FUNCTION IF EXISTS public.submit_registration(uuid,text,text,text,text,text,text,text,uuid,boolean,text,boolean);

CREATE OR REPLACE FUNCTION public.submit_registration(
  p_member_id uuid, phone text, name text, title text, gender text, email text,
  meal text, stay_mode text,
  p_invite_target_id uuid DEFAULT NULL,
  cross_consent boolean DEFAULT false,
  cross_note text DEFAULT NULL,
  p_declared_cross boolean DEFAULT false,
  p_accept_invitation_id uuid DEFAULT NULL,
  p_reject_invitation_ids uuid[] DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  existing_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  is_cross boolean := false;
  reg_id uuid;
  inv_id uuid;
  target_already_reg boolean := false;
  rej_id uuid;
  iv_check public.room_invitations%ROWTYPE;
  accept_res jsonb;
  paired_final boolean := false;
  room_no_final int := NULL;
BEGIN
  IF p_member_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'missing_member'); END IF;
  IF phone IS NULL OR phone !~ '^09[0-9]{8}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_phone'); END IF;
  IF gender NOT IN ('M','F') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_gender'); END IF;
  IF meal NOT IN ('葷','素') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_meal'); END IF;
  IF stay_mode NOT IN ('pool','invite','single','none','paired') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_stay_mode'); END IF;

  SELECT * INTO existing_reg FROM public.registrations WHERE registrations.member_id = p_member_id;
  IF FOUND AND existing_reg.phone IS DISTINCT FROM phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_registered_phone_mismatch');
  END IF;

  UPDATE public.directory_members
    SET name = COALESCE(NULLIF(submit_registration.name, ''), directory_members.name),
        title = COALESCE(submit_registration.title, directory_members.title),
        gender = submit_registration.gender,
        email = NULLIF(submit_registration.email, ''),
        phone = submit_registration.phone
    WHERE id = p_member_id;

  INSERT INTO public.registrations (member_id, phone, gender, meal, stay_mode)
    VALUES (p_member_id, submit_registration.phone, submit_registration.gender, submit_registration.meal, submit_registration.stay_mode)
    ON CONFLICT (member_id) DO UPDATE
      SET phone = EXCLUDED.phone, gender = EXCLUDED.gender,
          meal = EXCLUDED.meal, stay_mode = EXCLUDED.stay_mode, updated_at = now()
    RETURNING id INTO reg_id;

  -- Reject listed invitations (only where B is target and still pending)
  IF p_reject_invitation_ids IS NOT NULL THEN
    FOREACH rej_id IN ARRAY p_reject_invitation_ids LOOP
      UPDATE public.room_invitations
        SET status='rejected', responded_at=now()
        WHERE id = rej_id AND target_member_id = p_member_id AND status = 'pending';
    END LOOP;
  END IF;

  -- Accept selected invitation
  IF p_accept_invitation_id IS NOT NULL THEN
    SELECT * INTO iv_check FROM public.room_invitations WHERE id = p_accept_invitation_id;
    IF NOT FOUND OR iv_check.target_member_id <> p_member_id THEN
      RAISE EXCEPTION 'accept_invitation_invalid' USING ERRCODE='P0001';
    END IF;
    IF iv_check.status <> 'pending' THEN
      RAISE EXCEPTION 'already_responded' USING ERRCODE='P0001';
    END IF;
    accept_res := public._accept_invitation_core(p_accept_invitation_id, cross_note);
    IF NOT (accept_res->>'ok')::boolean THEN
      RAISE EXCEPTION '%', (accept_res->>'error') USING ERRCODE='P0001';
    END IF;
    paired_final := true;
    room_no_final := (accept_res->>'room_no')::int;
  ELSIF stay_mode = 'invite' AND p_invite_target_id IS NOT NULL THEN
    SELECT * INTO target_dir FROM public.directory_members WHERE id = p_invite_target_id;
    IF target_dir.gender IS NOT NULL THEN
      is_cross := (target_dir.gender <> gender);
    ELSE
      is_cross := COALESCE(p_declared_cross, false);
    END IF;
    IF is_cross AND (NOT cross_consent OR cross_note IS NULL OR length(trim(cross_note)) < 2) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'cross_gender_requires_consent');
    END IF;
    SELECT EXISTS(SELECT 1 FROM public.registrations WHERE registrations.member_id = p_invite_target_id) INTO target_already_reg;
    INSERT INTO public.room_invitations (inviter_member_id, target_member_id, status, target_registered_at_create, cross_gender, inviter_cross_note)
      VALUES (p_member_id, p_invite_target_id, 'pending', target_already_reg, is_cross, CASE WHEN is_cross THEN trim(cross_note) ELSE NULL END)
      RETURNING id INTO inv_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'registration_id', reg_id, 'invitation_id', inv_id,
    'paired', paired_final, 'room_no', room_no_final);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_registration(uuid,text,text,text,text,text,text,text,uuid,boolean,text,boolean,uuid,uuid[]) TO anon, authenticated;

-- Auto-pairing: preview (read-only)
CREATE OR REPLACE FUNCTION public.admin_preview_auto_pairing(admin_token uuid, strategy text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  g text;
  pairs jsonb := '[]'::jsonb;
  unpaired jsonb := '[]'::jsonb;
  ids uuid[];
  i int;
  a record; b record;
  male_pairs int := 0;
  female_pairs int := 0;
  order_sql text;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  IF strategy NOT IN ('same_level','same_township','cross_township','random') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_strategy');
  END IF;

  order_sql := CASE strategy
    WHEN 'same_level'     THEN 'dm.level, r.created_at'
    WHEN 'same_township'  THEN 'dm.township, r.created_at'
    WHEN 'cross_township' THEN 'row_number() over (partition by dm.township order by r.created_at), dm.township, r.created_at'
    ELSE 'random()'
  END;

  FOREACH g IN ARRAY ARRAY['M','F'] LOOP
    EXECUTE format($f$
      SELECT ARRAY(
        SELECT dm.id FROM public.registrations r
        JOIN public.directory_members dm ON dm.id = r.member_id
        WHERE r.stay_mode='pool' AND r.gender=%L
          AND NOT EXISTS (
            SELECT 1 FROM public.room_assignments ra
            WHERE ra.active AND (ra.member_a_id=dm.id OR ra.member_b_id=dm.id)
          )
        ORDER BY %s
      )
    $f$, g, order_sql) INTO ids;

    IF ids IS NULL THEN CONTINUE; END IF;
    i := 1;
    WHILE i + 1 <= array_length(ids,1) LOOP
      SELECT dm.id, dm.name, dm.organization, dm.township, dm.level INTO a FROM public.directory_members dm WHERE dm.id = ids[i];
      SELECT dm.id, dm.name, dm.organization, dm.township, dm.level INTO b FROM public.directory_members dm WHERE dm.id = ids[i+1];
      pairs := pairs || jsonb_build_object(
        'a_member_id', a.id, 'a_name', a.name, 'a_org', a.organization, 'a_township', a.township, 'a_level', a.level,
        'b_member_id', b.id, 'b_name', b.name, 'b_org', b.organization, 'b_township', b.township, 'b_level', b.level,
        'gender', g
      );
      IF g='M' THEN male_pairs := male_pairs+1; ELSE female_pairs := female_pairs+1; END IF;
      i := i + 2;
    END LOOP;
    IF array_length(ids,1) % 2 = 1 THEN
      SELECT dm.id, dm.name, dm.organization, dm.township INTO a FROM public.directory_members dm WHERE dm.id = ids[array_length(ids,1)];
      unpaired := unpaired || jsonb_build_object('member_id', a.id, 'name', a.name, 'org', a.organization, 'township', a.township, 'gender', g);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'pairs', pairs, 'unpaired', unpaired,
    'summary', jsonb_build_object('male_pairs', male_pairs, 'female_pairs', female_pairs, 'unpaired_count', jsonb_array_length(unpaired)));
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_preview_auto_pairing(uuid, text) TO anon, authenticated;

-- Auto-pairing: commit (writes only what admin approved, revalidates each pair)
CREATE OR REPLACE FUNCTION public.admin_commit_auto_pairing(admin_token uuid, pairs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  p jsonb; a_id uuid; b_id uuid;
  a_reg public.registrations%ROWTYPE;
  b_reg public.registrations%ROWTYPE;
  has_active boolean;
  created int := 0;
  skipped jsonb := '[]'::jsonb;
  new_room int;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  IF jsonb_typeof(pairs) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_pairs');
  END IF;

  FOR p IN SELECT * FROM jsonb_array_elements(pairs) LOOP
    BEGIN
      a_id := (p->>'a_member_id')::uuid;
      b_id := (p->>'b_member_id')::uuid;
      IF a_id IS NULL OR b_id IS NULL OR a_id = b_id THEN
        skipped := skipped || jsonb_build_object('pair', p, 'reason', 'invalid_ids'); CONTINUE;
      END IF;
      SELECT * INTO a_reg FROM public.registrations WHERE member_id = a_id FOR UPDATE;
      IF NOT FOUND THEN skipped := skipped || jsonb_build_object('pair', p, 'reason', 'a_not_registered'); CONTINUE; END IF;
      SELECT * INTO b_reg FROM public.registrations WHERE member_id = b_id FOR UPDATE;
      IF NOT FOUND THEN skipped := skipped || jsonb_build_object('pair', p, 'reason', 'b_not_registered'); CONTINUE; END IF;
      IF a_reg.stay_mode <> 'pool' OR b_reg.stay_mode <> 'pool' THEN
        skipped := skipped || jsonb_build_object('pair', p, 'reason', 'not_in_pool'); CONTINUE;
      END IF;
      IF a_reg.gender IS DISTINCT FROM b_reg.gender THEN
        skipped := skipped || jsonb_build_object('pair', p, 'reason', 'gender_mismatch'); CONTINUE;
      END IF;
      SELECT EXISTS(SELECT 1 FROM public.room_assignments
        WHERE active AND (member_a_id IN (a_id,b_id) OR member_b_id IN (a_id,b_id))) INTO has_active;
      IF has_active THEN
        skipped := skipped || jsonb_build_object('pair', p, 'reason', 'already_paired'); CONTINUE;
      END IF;

      new_room := nextval('public.room_no_seq');
      INSERT INTO public.room_assignments (member_a_id, member_b_id, source, cross_gender, active, room_no)
        VALUES (a_id, b_id, 'smart', false, true, new_room);
      UPDATE public.registrations SET stay_mode = 'paired' WHERE member_id IN (a_id, b_id);
      created := created + 1;
    EXCEPTION WHEN OTHERS THEN
      skipped := skipped || jsonb_build_object('pair', p, 'reason', SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'created', created, 'skipped', skipped);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_commit_auto_pairing(uuid, jsonb) TO anon, authenticated;
