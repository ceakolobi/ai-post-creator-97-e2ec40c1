-- Pastas de arquivos que antes eram criadas pelo painel. Privadas, só imagens, até 10 MB.
-- As regras por usuário (cada um só enxerga a própria pasta) estão nas migrações anteriores.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', false, 10485760, ARRAY['image/png','image/jpeg','image/webp','image/gif','image/svg+xml']),
  ('posts-instagram', 'posts-instagram', false, 10485760, ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Visitante sem login só precisa ver os links dos planos.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT ON public.plan_checkouts TO anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
