
CREATE OR REPLACE FUNCTION public.get_invitation_notice(p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE cnt int;
BEGIN
  IF p_member_id IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'pending_count', 0);
  END IF;
  SELECT count(*) INTO cnt FROM public.room_invitations
    WHERE target_member_id = p_member_id AND status = 'pending';
  RETURN jsonb_build_object('ok', true, 'pending_count', cnt);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_invitation_notice(uuid) TO anon, authenticated;
