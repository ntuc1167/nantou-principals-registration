
-- Respond to a room invitation (accept/reject) with phone verification
CREATE OR REPLACE FUNCTION public.respond_room_invitation(
  iv_id uuid,
  caller_phone text,
  action text,
  cross_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
  target_phone text;
  target_reg public.registrations%ROWTYPE;
  inviter_reg public.registrations%ROWTYPE;
BEGIN
  IF action NOT IN ('accept','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_action');
  END IF;

  SELECT * INTO iv FROM public.room_invitations WHERE id = iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;

  -- Verify caller is the target of the invitation
  SELECT phone INTO target_phone FROM public.directory_members WHERE id = iv.target_member_id;
  IF target_phone IS NULL OR target_phone <> caller_phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;

  IF action = 'reject' THEN
    UPDATE public.room_invitations
      SET status = 'rejected', responded_at = now(), accept_cross_note = cross_note
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  -- action = accept
  SELECT * INTO target_reg FROM public.registrations WHERE member_id = iv.target_member_id;
  SELECT * INTO inviter_reg FROM public.registrations WHERE member_id = iv.inviter_member_id;

  IF target_reg.id IS NULL OR inviter_reg.id IS NULL THEN
    -- Cannot finalize until both registered; mark as accepted_draft
    UPDATE public.room_invitations
      SET status = 'accepted_draft', responded_at = now(), accept_cross_note = cross_note
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'accepted_draft');
  END IF;

  -- Both registered → finalize pairing
  UPDATE public.room_invitations
    SET status = 'accepted', responded_at = now(), accept_cross_note = cross_note
    WHERE id = iv_id;

  -- Cancel other pending invitations touching either party
  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'superseded'
    WHERE id <> iv_id
      AND status IN ('pending','accepted_draft')
      AND (inviter_member_id IN (iv.inviter_member_id, iv.target_member_id)
        OR target_member_id  IN (iv.inviter_member_id, iv.target_member_id));

  -- Release any prior active assignment involving either party
  UPDATE public.room_assignments
    SET active = false, released_at = now(), released_by = 'superseded'
    WHERE active = true
      AND (member_a_id IN (iv.inviter_member_id, iv.target_member_id)
        OR member_b_id IN (iv.inviter_member_id, iv.target_member_id));

  INSERT INTO public.room_assignments (member_a_id, member_b_id, source, cross_gender, cross_note, active)
    VALUES (iv.inviter_member_id, iv.target_member_id, 'invitation', iv.cross_gender, cross_note, true);

  UPDATE public.registrations SET stay_mode = 'paired'
    WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);

  RETURN jsonb_build_object('ok', true, 'status', 'paired');
END;
$$;

GRANT EXECUTE ON FUNCTION public.respond_room_invitation(uuid, text, text, text) TO anon, authenticated;

-- Cancel a pending invitation as the inviter (phone-verified)
CREATE OR REPLACE FUNCTION public.cancel_room_invitation(
  iv_id uuid,
  caller_phone text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  iv public.room_invitations%ROWTYPE;
  inviter_phone text;
BEGIN
  SELECT * INTO iv FROM public.room_invitations WHERE id = iv_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'not_found'); END IF;
  IF iv.status NOT IN ('pending','accepted_draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_responded');
  END IF;

  SELECT phone INTO inviter_phone FROM public.directory_members WHERE id = iv.inviter_member_id;
  IF inviter_phone IS NULL OR inviter_phone <> caller_phone THEN
    RETURN jsonb_build_object('ok', false, 'error', 'phone_mismatch');
  END IF;

  UPDATE public.room_invitations
    SET status = 'cancelled', cancel_reason = 'inviter_cancel', responded_at = now()
    WHERE id = iv_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_room_invitation(uuid, text) TO anon, authenticated;
