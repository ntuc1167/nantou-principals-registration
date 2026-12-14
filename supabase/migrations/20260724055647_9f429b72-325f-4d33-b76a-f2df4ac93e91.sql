
-- admin_sessions
CREATE TABLE public.admin_sessions (
  token uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
GRANT ALL ON public.admin_sessions TO service_role;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies: only accessible through SECURITY DEFINER functions.

-- helper
CREATE OR REPLACE FUNCTION public.is_admin_session_valid(token uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.admin_sessions WHERE admin_sessions.token = is_admin_session_valid.token AND expires_at > now());
$$;

-- admin_login: reuse verify_admin_password logic and issue token
CREATE OR REPLACE FUNCTION public.admin_login(pw text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  rec public.admin_credentials%ROWTYPE;
  ok boolean;
  new_token uuid;
BEGIN
  PERFORM pg_sleep(1);
  SELECT * INTO rec FROM public.admin_credentials WHERE id = 1 FOR UPDATE;
  IF NOT FOUND OR rec.password_hash IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;
  IF rec.locked_until IS NOT NULL AND rec.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'locked');
  END IF;
  IF rec.password_hash NOT LIKE '$2%' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;
  ok := extensions.crypt(pw, rec.password_hash) = rec.password_hash;
  IF ok THEN
    UPDATE public.admin_credentials SET failed_attempts = 0, locked_until = NULL WHERE id = 1;
    INSERT INTO public.admin_sessions (expires_at) VALUES (now() + interval '4 hours') RETURNING token INTO new_token;
    RETURN jsonb_build_object('ok', true, 'token', new_token);
  ELSE
    UPDATE public.admin_credentials
      SET failed_attempts = rec.failed_attempts + 1,
          locked_until = CASE WHEN rec.failed_attempts + 1 >= 5 THEN now() + interval '10 minutes' ELSE locked_until END
      WHERE id = 1;
    IF rec.failed_attempts + 1 >= 5 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'locked');
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_password');
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_login(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_session_valid(uuid) TO anon, authenticated;

-- admin_delete_registration
CREATE OR REPLACE FUNCTION public.admin_delete_registration(admin_token uuid, reg_id uuid, member_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  DELETE FROM public.room_invitations
    WHERE inviter_member_id = admin_delete_registration.member_id
       OR target_member_id  = admin_delete_registration.member_id;
  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'admin'
    WHERE active = true
      AND (member_a_id = admin_delete_registration.member_id
        OR member_b_id = admin_delete_registration.member_id);
  DELETE FROM public.registrations WHERE id = admin_delete_registration.reg_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_registration(uuid, uuid, uuid) TO anon, authenticated;

-- admin_cancel_invitation
CREATE OR REPLACE FUNCTION public.admin_cancel_invitation(admin_token uuid, iv_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'admin_cancel', responded_at = now()
    WHERE id = iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_cancel_invitation(uuid, uuid) TO anon, authenticated;

-- admin_delete_invitation
CREATE OR REPLACE FUNCTION public.admin_delete_invitation(admin_token uuid, iv_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT * INTO iv FROM public.room_invitations WHERE id = iv_id;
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
  DELETE FROM public.room_invitations WHERE id = iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_invitation(uuid, uuid) TO anon, authenticated;

-- admin_create_invitation
CREATE OR REPLACE FUNCTION public.admin_create_invitation(admin_token uuid, inviter_member_id uuid, target_member_id uuid, cross_gender boolean, cross_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_registered boolean;
  new_id uuid;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT EXISTS(SELECT 1 FROM public.registrations WHERE registrations.member_id = admin_create_invitation.target_member_id) INTO target_registered;
  INSERT INTO public.room_invitations (inviter_member_id, target_member_id, status, cross_gender, inviter_cross_note, target_registered_at_create)
    VALUES (admin_create_invitation.inviter_member_id, admin_create_invitation.target_member_id, 'pending', cross_gender,
            CASE WHEN cross_gender THEN COALESCE(NULLIF(trim(cross_note), ''), '由管理員代建立') ELSE NULL END,
            target_registered)
    RETURNING id INTO new_id;
  RETURN jsonb_build_object('ok', true, 'invitation_id', new_id);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_create_invitation(uuid, uuid, uuid, boolean, text) TO anon, authenticated;

-- admin_toggle_registration_open
CREATE OR REPLACE FUNCTION public.admin_toggle_registration_open(admin_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  new_val boolean;
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  UPDATE public.event_settings SET registration_open = NOT registration_open
    RETURNING registration_open INTO new_val;
  RETURN jsonb_build_object('ok', true, 'registration_open', new_val);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_toggle_registration_open(uuid) TO anon, authenticated;

-- admin_save_deadline
CREATE OR REPLACE FUNCTION public.admin_save_deadline(admin_token uuid, new_deadline timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin_session_valid(admin_token) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  UPDATE public.event_settings SET deadline = new_deadline;
  RETURN jsonb_build_object('ok', true);
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_save_deadline(uuid, timestamptz) TO anon, authenticated;
