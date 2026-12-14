CREATE POLICY "directory public update self fields"
ON public.directory_members FOR UPDATE
USING (true) WITH CHECK (true);