ALTER TABLE public.room_invitations DROP CONSTRAINT IF EXISTS room_invitations_status_check;
UPDATE public.room_invitations SET status='rejected' WHERE status='declined';
UPDATE public.room_invitations SET status='pending' WHERE status='accepted_draft';
ALTER TABLE public.room_invitations ADD CONSTRAINT room_invitations_status_check CHECK (status = ANY (ARRAY['pending','accepted','rejected','expired','cancelled','superseded']));