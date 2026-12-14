
-- Rename ambiguous parameters (prefix with p_) across RPCs. Must DROP first since arg names change.
DROP FUNCTION IF EXISTS public.submit_registration(uuid, text, text, text, text, text, text, text, uuid, boolean, text);
DROP FUNCTION IF EXISTS public.delete_own_registration(uuid, text);
DROP FUNCTION IF EXISTS public.respond_room_invitation(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.cancel_room_invitation(uuid, text);
DROP FUNCTION IF EXISTS public.admin_delete_registration(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.admin_cancel_invitation(uuid, uuid);
DROP FUNCTION IF EXISTS public.admin_delete_invitation(uuid, uuid);
DROP FUNCTION IF EXISTS public.admin_create_invitation(uuid, uuid, uuid, boolean, text);

-- submit_registration
CREATE OR REPLACE FUNCTION public.submit_registration(
  p_member_id uuid, phone text, name text, title text, gender text, email text,
  meal text, stay_mode text, p_invite_target_id uuid DEFAULT NULL,
  cross_consent boolean DEFAULT false, cross_note text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  existing_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  inviter_gender text;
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
  IF FOUND THEN
    IF existing_reg.phone IS DISTINCT FROM phone THEN
      RETURN jsonb_build_object('ok', false, 'error', 'already_registered_phone_mismatch');
    END IF;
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
      SET phone = EXCLUDED.phone,
          gender = EXCLUDED.gender,
          meal = EXCLUDED.meal,
          stay_mode = EXCLUDED.stay_mode,
          updated_at = now()
    RETURNING id INTO reg_id;

  IF stay_mode = 'invite' AND p_invite_target_id IS NOT NULL THEN
    SELECT * INTO target_dir FROM public.directory_members WHERE id = p_invite_target_id;
    inviter_gender := gender;
    is_cross := (target_dir.gender IS NOT NULL AND target_dir.gender <> inviter_gender);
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
$function$;

-- delete_own_registration
CREATE OR REPLACE FUNCTION public.delete_own_registration(p_member_id uuid, phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE existing_reg public.registrations%ROWTYPE;
BEGIN
  SELECT * INTO existing_reg FROM public.registrations WHERE registrations.member_id = p_member_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF existing_reg.phone IS DISTINCT FROM phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;
  DELETE FROM public.room_invitations
    WHERE inviter_member_id = p_member_id OR target_member_id = p_member_id;
  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'self_delete'
    WHERE active = true AND (member_a_id = p_member_id OR member_b_id = p_member_id);
  DELETE FROM public.registrations WHERE id = existing_reg.id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- respond_room_invitation
CREATE OR REPLACE FUNCTION public.respond_room_invitation(p_iv_id uuid, caller_phone text, action text, cross_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  iv public.room_invitations%ROWTYPE;
  target_reg public.registrations%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  new_room_no integer;
  paired_conflict boolean;
BEGIN
  IF action NOT IN ('accept','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_action');
  END IF;
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;

  IF action = 'reject' THEN
    UPDATE public.room_invitations
      SET status = 'rejected', responded_at = now(), accept_cross_note = cross_note
      WHERE id = p_iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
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

  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;

  IF target_reg.id IS NULL OR inviter_reg.id IS NULL THEN
    UPDATE public.room_invitations
      SET status = 'accepted_draft', responded_at = now(), accept_cross_note = cross_note
      WHERE id = p_iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'accepted_draft');
  END IF;

  UPDATE public.room_invitations
    SET status = 'accepted', responded_at = now(), accept_cross_note = cross_note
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
    VALUES (iv.inviter_member_id, iv.target_member_id, 'invitation', iv.cross_gender, cross_note, true, new_room_no);
  UPDATE public.registrations SET stay_mode = 'paired'
    WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);

  RETURN jsonb_build_object('ok', true, 'status', 'paired', 'room_no', new_room_no);
END;
$function$;

-- cancel_room_invitation
CREATE OR REPLACE FUNCTION public.cancel_room_invitation(p_iv_id uuid, caller_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  iv public.room_invitations%ROWTYPE;
  inviter_dir public.directory_members%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
BEGIN
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;
  SELECT * INTO inviter_dir FROM public.directory_members WHERE id = iv.inviter_member_id;
  IF inviter_dir.phone IS NULL OR inviter_dir.phone <> caller_phone THEN
    SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;
    IF inviter_reg.phone IS NULL OR inviter_reg.phone <> caller_phone THEN
      RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
    END IF;
  END IF;
  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'inviter_cancel', responded_at = now()
    WHERE id = p_iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- admin_delete_registration
CREATE OR REPLACE FUNCTION public.admin_delete_registration(admin_token uuid, p_reg_id uuid, p_member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  DELETE FROM public.room_invitations
    WHERE inviter_member_id = p_member_id OR target_member_id = p_member_id;
  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'admin'
    WHERE active = true AND (member_a_id = p_member_id OR member_b_id = p_member_id);
  DELETE FROM public.registrations WHERE id = p_reg_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- admin_cancel_invitation
CREATE OR REPLACE FUNCTION public.admin_cancel_invitation(admin_token uuid, p_iv_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'admin_cancel', responded_at = now()
    WHERE id = p_iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- admin_delete_invitation
CREATE OR REPLACE FUNCTION public.admin_delete_invitation(admin_token uuid, p_iv_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE iv public.room_invitations%ROWTYPE;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT * INTO iv FROM public.room_invitations WHERE id = p_iv_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status = 'accepted' THEN
    UPDATE public.room_assignments
      SET active = false, released_at = now(), released_by = 'admin_delete_invite'
      WHERE active = true
        AND ((member_a_id = iv.inviter_member_id AND member_b_id = iv.target_member_id)
          OR (member_a_id = iv.target_member_id AND member_b_id = iv.inviter_member_id));
    UPDATE public.registrations SET stay_mode = 'pool'
      WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);
  END IF;
  DELETE FROM public.room_invitations WHERE id = p_iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- admin_create_invitation
CREATE OR REPLACE FUNCTION public.admin_create_invitation(admin_token uuid, p_inviter_member_id uuid, p_target_member_id uuid, cross_gender boolean, cross_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  target_registered boolean;
  new_id uuid;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.registrations WHERE registrations.member_id = p_target_member_id) INTO target_registered;
  INSERT INTO public.room_invitations (inviter_member_id, target_member_id, status, cross_gender, inviter_cross_note, target_registered_at_create)
    VALUES (p_inviter_member_id, p_target_member_id, 'pending', cross_gender,
            CASE WHEN cross_gender THEN COALESCE(NULLIF(trim(cross_note), ''), '由管理員代建立') ELSE NULL END,
            target_registered)
    RETURNING id INTO new_id;
  RETURN jsonb_build_object('ok', true, 'invitation_id', new_id);
END;
$function$;
