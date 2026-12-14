ALTER TABLE public.room_assignments DROP CONSTRAINT IF EXISTS room_assignments_source_check;
ALTER TABLE public.room_assignments ADD CONSTRAINT room_assignments_source_check CHECK (source = ANY (ARRAY['manual_accept'::text, 'smart'::text, 'invitation'::text, 'admin'::text]));

-- Backfill the stuck accepted_draft invitation for 周正平 → 莊宗翰 now that both are registered
DO $$
DECLARE
  iv RECORD;
  new_room integer;
BEGIN
  FOR iv IN
    SELECT ri.* FROM public.room_invitations ri
    WHERE ri.status = 'accepted_draft'
      AND EXISTS (SELECT 1 FROM public.registrations WHERE member_id = ri.inviter_member_id)
      AND EXISTS (SELECT 1 FROM public.registrations WHERE member_id = ri.target_member_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.room_assignments ra
         WHERE ra.active
           AND ((ra.member_a_id = ri.inviter_member_id AND ra.member_b_id = ri.target_member_id)
             OR (ra.member_a_id = ri.target_member_id AND ra.member_b_id = ri.inviter_member_id))
      )
  LOOP
    new_room := nextval('public.room_no_seq');
    INSERT INTO public.room_assignments (member_a_id, member_b_id, source, cross_gender, cross_note, active, room_no)
      VALUES (iv.inviter_member_id, iv.target_member_id, 'invitation', iv.cross_gender, iv.accept_cross_note, true, new_room);
    UPDATE public.room_invitations SET status = 'accepted' WHERE id = iv.id;
    UPDATE public.registrations SET stay_mode = 'paired'
      WHERE member_id IN (iv.inviter_member_id, iv.target_member_id);
  END LOOP;
END $$;