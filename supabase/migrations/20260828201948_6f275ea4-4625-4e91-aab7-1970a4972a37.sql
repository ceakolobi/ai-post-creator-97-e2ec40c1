DROP POLICY IF EXISTS "posts_public_read" ON public.posts_gerados;
CREATE POLICY "posts_public_read" ON public.posts_gerados FOR SELECT TO anon, authenticated USING (true);
GRANT SELECT ON public.posts_gerados TO anon;