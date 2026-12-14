
-- D. Drop old 2-arg overload
DROP FUNCTION IF EXISTS public.admin_import_directory(admin_token uuid, rows jsonb);

-- B1. Close public read on room_invitations
DROP POLICY IF EXISTS "invitations public read" ON public.room_invitations;
REVOKE SELECT ON public.room_invitations FROM anon, authenticated;

-- B2. get_my_invitations RPC
CREATE OR REPLACE FUNCTION public.get_my_invitations(p_name text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member_id uuid;
  result jsonb;
BEGIN
  SELECT dm.id INTO v_member_id
    FROM public.registrations r
    JOIN public.directory_members dm ON dm.id = r.member_id
   WHERE r.phone = p_phone AND dm.name = p_name
   LIMIT 1;
  IF v_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb) INTO result FROM (
    SELECT iv.id, iv.inviter_member_id, iv.target_member_id, iv.status, iv.cross_gender,
           iv.inviter_cross_note, iv.created_at, iv.responded_at, iv.cancel_reason,
           CASE WHEN iv.inviter_member_id = v_member_id THEN 'inviter' ELSE 'target' END AS my_role,
           other.name AS other_name, other.organization AS other_organization,
           other.title AS other_title, other.township AS other_township, other.gender AS other_gender
      FROM public.room_invitations iv
      JOIN public.directory_members other
        ON other.id = CASE WHEN iv.inviter_member_id = v_member_id THEN iv.target_member_id ELSE iv.inviter_member_id END
     WHERE iv.inviter_member_id = v_member_id OR iv.target_member_id = v_member_id
  ) t;
  RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'invitations', result);
END;
$$;
GRANT EXECUTE ON FUNCTION public.get_my_invitations(text, text) TO anon, authenticated;

-- Admin list invitations (admin.tsx needs it)
CREATE OR REPLACE FUNCTION public.admin_list_invitations(admin_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE result jsonb;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT COALESCE(jsonb_agg(row_to_json(iv) ORDER BY iv.created_at DESC), '[]'::jsonb)
    INTO result FROM public.room_invitations iv;
  RETURN jsonb_build_object('ok', true, 'invitations', result);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_list_invitations(uuid) TO anon, authenticated;

-- C1. submit_registration: add p_declared_cross for unknown-gender targets
CREATE OR REPLACE FUNCTION public.submit_registration(
  p_member_id uuid, phone text, name text, title text, gender text, email text,
  meal text, stay_mode text, p_invite_target_id uuid DEFAULT NULL,
  cross_consent boolean DEFAULT false, cross_note text DEFAULT NULL,
  p_declared_cross boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  is_cross boolean := false;
  reg_id uuid;
  inv_id uuid;
  target_already_reg boolean := false;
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

  IF stay_mode = 'invite' AND p_invite_target_id IS NOT NULL THEN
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

  RETURN jsonb_build_object('ok', true, 'registration_id', reg_id, 'invitation_id', inv_id);
END;
$$;

-- A + C2. respond_room_invitation: require both registered, verify with registrations.phone,
-- re-evaluate cross-gender at accept time, no accepted_draft.
CREATE OR REPLACE FUNCTION public.respond_room_invitation(
  p_iv_id uuid, caller_phone text, action text, cross_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
  target_reg public.registrations%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  inviter_dir public.directory_members%ROWTYPE;
  new_room_no integer;
  paired_conflict boolean;
  is_cross_now boolean;
BEGIN
  IF action NOT IN ('accept','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_action');
  END IF;
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;

  -- Target must be registered; phone must match registration
  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'must_register_first');
  END IF;
  IF target_reg.phone IS DISTINCT FROM caller_phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;

  IF action = 'reject' THEN
    UPDATE public.room_invitations
      SET status = 'rejected', responded_at = now(), accept_cross_note = cross_note
      WHERE id = p_iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  -- Accept: inviter must also be registered
  SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'inviter_not_registered');
  END IF;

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

  -- Re-evaluate cross-gender using actual genders now (both registered => both have gender)
  SELECT * INTO target_dir FROM public.directory_members WHERE id = iv.target_member_id;
  SELECT * INTO inviter_dir FROM public.directory_members WHERE id = iv.inviter_member_id;
  is_cross_now := (target_dir.gender IS NOT NULL AND inviter_dir.gender IS NOT NULL
                   AND target_dir.gender <> inviter_dir.gender);
  IF is_cross_now AND (cross_note IS NULL OR length(trim(cross_note)) < 2) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'cross_gender_requires_consent');
  END IF;

  UPDATE public.room_invitations
    SET status = 'accepted', responded_at = now(),
        accept_cross_note = cross_note, cross_gender = is_cross_now
    WHERE id = p_iv_id;

  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'superseded'
    WHERE id <> p_iv_id
      AND status IN ('pending','accepted_draft')
      AND (inviter_member_id IN (iv.inviter_member_id, iv.target_member_id)
        OR target_member_id  IN (iv.inviter_member_id, iv.target_member_id));

  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'superseded'
    WHERE active = true
      AND (member_a_id IN (iv.inviter_member_id, iv.target_member_id)
        OR member_b_id IN (iv.inviter_member_id, iv.target_member_id));

  new_room_no := nextval('public.room_no_seq');
  INSERT INTO public.room_assignments (member_a_id, member_b_id, source, cross_gender, cross_note, active, room_no)
    VALUES (iv.inviter_member_id, iv.target_member_id, 'invitation', is_cross_now, cross_note, true, new_room_no);
  UPDATE public.registrations SET stay_mode = 'paired'
    WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);

  RETURN jsonb_build_object('ok', true, 'status', 'paired', 'room_no', new_room_no);
END;
$$;
