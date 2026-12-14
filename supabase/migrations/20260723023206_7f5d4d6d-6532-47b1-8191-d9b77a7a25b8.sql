
ALTER TABLE public.room_assignments ADD COLUMN IF NOT EXISTS room_no integer UNIQUE;

CREATE SEQUENCE IF NOT EXISTS public.room_no_seq START 1001 MINVALUE 1001 MAXVALUE 1200 NO CYCLE;

-- Backfill existing active assignments that lack a room_no
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.room_assignments WHERE active = true AND room_no IS NULL ORDER BY created_at LOOP
    UPDATE public.room_assignments SET room_no = nextval('public.room_no_seq') WHERE id = r.id;
  END LOOP;
END $$;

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

  IF action = 'reject' THEN
    UPDATE public.room_invitations
      SET status = 'rejected', responded_at = now(), accept_cross_note = cross_note
      WHERE id = iv_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  -- Block accepting if either party is already actively paired with someone else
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

GRANT SELECT ON public.room_assignments TO anon, authenticated;
