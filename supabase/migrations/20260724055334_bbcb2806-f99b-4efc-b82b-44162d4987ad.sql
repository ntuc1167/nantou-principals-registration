
-- 1) Drop overly permissive write policies
DROP POLICY IF EXISTS "registrations public insert" ON public.registrations;
DROP POLICY IF EXISTS "registrations public update" ON public.registrations;
DROP POLICY IF EXISTS "registrations public delete" ON public.registrations;

DROP POLICY IF EXISTS "invitations public insert" ON public.room_invitations;
DROP POLICY IF EXISTS "invitations public update" ON public.room_invitations;
DROP POLICY IF EXISTS "invitations public delete" ON public.room_invitations;

DROP POLICY IF EXISTS "assignments public insert" ON public.room_assignments;
DROP POLICY IF EXISTS "assignments public update" ON public.room_assignments;

DROP POLICY IF EXISTS "directory public update self fields" ON public.directory_members;

-- 2) Revoke direct write privileges from anon/authenticated
REVOKE INSERT, UPDATE, DELETE ON public.registrations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.room_invitations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.room_assignments FROM anon, authenticated;
REVOKE UPDATE, DELETE ON public.directory_members FROM anon, authenticated;
-- Keep INSERT on directory_members for the self-add policy

-- Ensure SELECT still granted
GRANT SELECT ON public.registrations TO anon, authenticated;
GRANT SELECT ON public.room_invitations TO anon, authenticated;
GRANT SELECT ON public.room_assignments TO anon, authenticated;
GRANT SELECT ON public.directory_members TO anon, authenticated;
GRANT INSERT ON public.directory_members TO anon, authenticated;

-- 3) respond_room_invitation with phone verification
CREATE OR REPLACE FUNCTION public.respond_room_invitation(iv_id uuid, caller_phone text, action text, cross_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  SELECT * INTO iv FROM public.room_invitations WHERE id = iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;

  -- Phone verification: caller must be the target
  SELECT * INTO target_dir FROM public.directory_members WHERE id = iv.target_member_id;
  IF target_dir.phone IS NULL OR target_dir.phone <> caller_phone THEN
    -- Also allow match against registrations.phone (may have been updated at submit time)
    SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
    IF target_reg.phone IS NULL OR target_reg.phone <> caller_phone THEN
      RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
    END IF;
  END IF;

  IF action = 'reject' THEN
    UPDATE public.room_invitations
      SET status = 'rejected', responded_at = now(), accept_cross_note = cross_note
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.room_assignments ra
     WHERE ra.active = true
       AND (
         (ra.member_a_id IN (iv.inviter_member_id, iv.target_member_id)
          AND ra.member_b_id NOT IN (iv.inviter_member_id, iv.target_member_id))
      OR (ra.member_b_id IN (iv.inviter_member_id, iv.target_member_id)
          AND ra.member_a_id NOT IN (iv.inviter_member_id, iv.target_member_id))
       )
  ) INTO paired_conflict;

  IF paired_conflict THEN
    UPDATE public.room_invitations
      SET status = 'cancelled', cancel_reason = 'already_paired', responded_at = now()
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', false, 'error', 'already_paired');
  END IF;

  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;

  IF target_reg.id IS NULL OR inviter_reg.id IS NULL THEN
    UPDATE public.room_invitations
      SET status = 'accepted_draft', responded_at = now(), accept_cross_note = cross_note
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'accepted_draft');
  END IF;

  UPDATE public.room_invitations
    SET status = 'accepted', responded_at = now(), accept_cross_note = cross_note
    WHERE id = iv_id;

  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'superseded'
    WHERE id <> iv_id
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

-- 4) cancel_room_invitation with phone verification
CREATE OR REPLACE FUNCTION public.cancel_room_invitation(iv_id uuid, caller_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  iv public.room_invitations%ROWTYPE;
  inviter_dir public.directory_members%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
BEGIN
  SELECT * INTO iv FROM public.room_invitations WHERE id = iv_id FOR UPDATE;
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
    WHERE id = iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- 5) submit_registration RPC
CREATE OR REPLACE FUNCTION public.submit_registration(
  member_id uuid,
  phone text,
  name text,
  title text,
  gender text,
  email text,
  meal text,
  stay_mode text,
  invite_target_id uuid DEFAULT NULL,
  cross_consent boolean DEFAULT false,
  cross_note text DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  existing_reg public.registrations%ROWTYPE;
  target_dir public.directory_members%ROWTYPE;
  inviter_gender text;
  is_cross boolean := false;
  reg_id uuid;
  inv_id uuid;
  target_already_reg boolean := false;
BEGIN
  IF member_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'missing_member'); END IF;
  IF phone IS NULL OR phone !~ '^09[0-9]{8}$' THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_phone'); END IF;
  IF gender NOT IN ('M','F') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_gender'); END IF;
  IF meal NOT IN ('葷','素') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_meal'); END IF;
  IF stay_mode NOT IN ('pool','invite','single','none','paired') THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_stay_mode'); END IF;

  SELECT * INTO existing_reg FROM public.registrations WHERE registrations.member_id = submit_registration.member_id;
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
    WHERE id = submit_registration.member_id;

  INSERT INTO public.registrations (member_id, phone, gender, meal, stay_mode)
    VALUES (submit_registration.member_id, submit_registration.phone, submit_registration.gender, submit_registration.meal, submit_registration.stay_mode)
    ON CONFLICT (member_id) DO UPDATE
      SET phone = EXCLUDED.phone,
          gender = EXCLUDED.gender,
          meal = EXCLUDED.meal,
          stay_mode = EXCLUDED.stay_mode,
          updated_at = now()
    RETURNING id INTO reg_id;

  IF stay_mode = 'invite' AND invite_target_id IS NOT NULL THEN
    SELECT * INTO target_dir FROM public.directory_members WHERE id = invite_target_id;
    inviter_gender := gender;
    is_cross := (target_dir.gender IS NOT NULL AND target_dir.gender <> inviter_gender);
    IF is_cross AND (NOT cross_consent OR cross_note IS NULL OR length(trim(cross_note)) < 2) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'cross_gender_requires_consent');
    END IF;
    SELECT EXISTS(SELECT 1 FROM public.registrations WHERE registrations.member_id = invite_target_id) INTO target_already_reg;

    INSERT INTO public.room_invitations (inviter_member_id, target_member_id, status, target_registered_at_create, cross_gender, inviter_cross_note)
      VALUES (submit_registration.member_id, invite_target_id, 'pending', target_already_reg, is_cross, CASE WHEN is_cross THEN trim(cross_note) ELSE NULL END)
      RETURNING id INTO inv_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'registration_id', reg_id, 'invitation_id', inv_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.submit_registration(uuid, text, text, text, text, text, text, text, uuid, boolean, text) TO anon, authenticated;

-- 6) delete_own_registration RPC
CREATE OR REPLACE FUNCTION public.delete_own_registration(member_id uuid, phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  existing_reg public.registrations%ROWTYPE;
BEGIN
  SELECT * INTO existing_reg FROM public.registrations WHERE registrations.member_id = delete_own_registration.member_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF existing_reg.phone IS DISTINCT FROM phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;

  DELETE FROM public.room_invitations
    WHERE inviter_member_id = delete_own_registration.member_id
       OR target_member_id = delete_own_registration.member_id;
  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'self_delete'
    WHERE active = true
      AND (member_a_id = delete_own_registration.member_id
        OR member_b_id = delete_own_registration.member_id);
  DELETE FROM public.registrations WHERE id = existing_reg.id;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.delete_own_registration(uuid, text) TO anon, authenticated;

-- 7) admin_credentials hardening
ALTER TABLE public.admin_credentials
  ADD COLUMN IF NOT EXISTS failed_attempts int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

-- Rehash any plaintext password as bcrypt
UPDATE public.admin_credentials
  SET password_hash = extensions.crypt(password_hash, extensions.gen_salt('bf', 10))
  WHERE password_hash NOT LIKE '$2%';

CREATE OR REPLACE FUNCTION public.verify_admin_password(pw text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  rec public.admin_credentials%ROWTYPE;
  ok boolean;
BEGIN
  PERFORM pg_sleep(1);
  SELECT * INTO rec FROM public.admin_credentials WHERE id = 1 FOR UPDATE;
  IF NOT FOUND OR rec.password_hash IS NULL THEN RETURN false; END IF;
  IF rec.locked_until IS NOT NULL AND rec.locked_until > now() THEN RETURN false; END IF;
  IF rec.password_hash NOT LIKE '$2%' THEN RETURN false; END IF;
  ok := extensions.crypt(pw, rec.password_hash) = rec.password_hash;
  IF ok THEN
    UPDATE public.admin_credentials SET failed_attempts = 0, locked_until = NULL WHERE id = 1;
    RETURN true;
  ELSE
    UPDATE public.admin_credentials
      SET failed_attempts = rec.failed_attempts + 1,
          locked_until = CASE WHEN rec.failed_attempts + 1 >= 5 THEN now() + interval '10 minutes' ELSE locked_until END
      WHERE id = 1;
    RETURN false;
  END IF;
END;
$function$;
