-- Vídeos e publicação automática.
-- 1) Fecha a leitura pública dos posts: até aqui qualquer visitante sem login
--    conseguia ler os posts de todos os usuários.
DROP POLICY IF EXISTS "posts_public_read" ON public.posts_gerados;
REVOKE SELECT ON public.posts_gerados FROM anon;

-- As imagens também: cada usuário só lê a própria pasta (os links assinados continuam valendo).
DROP POLICY IF EXISTS "posts images read" ON storage.objects;
DROP POLICY IF EXISTS "posts images own read" ON storage.objects;
CREATE POLICY "posts images own read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'posts-instagram' AND (storage.foldername(name))[1] = (auth.uid())::text);

-- 2) Vídeos
CREATE TABLE public.videos_gerados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  tema text NOT NULL CHECK (char_length(tema) BETWEEN 3 AND 200),
  roteiro text NOT NULL CHECK (char_length(roteiro) BETWEEN 20 AND 1500),
  legenda text NOT NULL DEFAULT '' CHECK (char_length(legenda) <= 2200),
  voz text NOT NULL,
  status text NOT NULL DEFAULT 'gerando' CHECK (status IN ('gerando','pronto','erro')),
  motor_ref text,
  video_path text,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX videos_gerados_user_idx ON public.videos_gerados (user_id, created_at DESC);
ALTER TABLE public.videos_gerados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.videos_gerados FROM anon, authenticated;
-- Sem DELETE e sem escrita em created_at/user_id: senão daria para zerar a cota.
GRANT SELECT ON public.videos_gerados TO authenticated;
GRANT INSERT (tema, roteiro, legenda, voz) ON public.videos_gerados TO authenticated;
GRANT UPDATE (legenda, status, motor_ref, video_path, erro) ON public.videos_gerados TO authenticated;
GRANT ALL ON public.videos_gerados TO service_role;
CREATE POLICY "own videos select" ON public.videos_gerados FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own videos insert" ON public.videos_gerados FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own videos update" ON public.videos_gerados FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3) Cota mensal conferida no banco (a tela pode ser burlada, o banco não).
CREATE OR REPLACE FUNCTION private.limite_videos(_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.has_role(_user_id, 'admin'::app_role) THEN -1
    ELSE COALESCE((
      SELECT CASE
        WHEN s.status IN ('cancelado','inativo','expirado','reembolsado') THEN 0
        WHEN s.plano_ativo = 'agencia' THEN 60
        WHEN s.plano_ativo = 'profissional' THEN 12
        WHEN s.plano_ativo = 'essencial' THEN 4
        WHEN s.status = 'trial' AND s.trial_started_at + make_interval(days => s.trial_days) > now() THEN 1
        ELSE 0 END
      FROM public.subscriptions s WHERE s.user_id = _user_id), 0)
  END
$$;
REVOKE ALL ON FUNCTION private.limite_videos(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION private.conferir_cota_videos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE limite integer; validos integer; tentativas integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text, 42));
  limite := private.limite_videos(NEW.user_id);
  IF limite = -1 THEN RETURN NEW; END IF;
  SELECT count(*) FILTER (WHERE status <> 'erro'), count(*) INTO validos, tentativas
  FROM public.videos_gerados
  WHERE user_id = NEW.user_id
    AND created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
  -- Falha não gasta a cota, mas há um teto de tentativas.
  IF validos >= limite OR tentativas >= limite * 2 THEN
    RAISE EXCEPTION 'COTA_VIDEOS' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.conferir_cota_videos() FROM PUBLIC;
CREATE TRIGGER conferir_cota_videos BEFORE INSERT ON public.videos_gerados
FOR EACH ROW EXECUTE FUNCTION private.conferir_cota_videos();

-- 4) Publicações nas redes
CREATE TABLE public.publicacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id uuid NOT NULL REFERENCES public.videos_gerados(id) ON DELETE CASCADE,
  redes text[] NOT NULL CHECK (cardinality(redes) BETWEEN 1 AND 4 AND redes <@ ARRAY['instagram','facebook','youtube','tiktok']),
  agendado_para timestamptz,
  status text NOT NULL DEFAULT 'enviando' CHECK (status IN ('enviando','agendado','publicado','parcial','erro')),
  job_id text,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX publicacoes_user_idx ON public.publicacoes (user_id, created_at DESC);
CREATE INDEX publicacoes_video_idx ON public.publicacoes (video_id);
ALTER TABLE public.publicacoes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.publicacoes FROM anon, authenticated;
GRANT SELECT ON public.publicacoes TO authenticated;
GRANT INSERT (video_id, redes, agendado_para) ON public.publicacoes TO authenticated;
GRANT UPDATE (status, job_id, erro) ON public.publicacoes TO authenticated;
GRANT ALL ON public.publicacoes TO service_role;
CREATE POLICY "own publicacoes select" ON public.publicacoes FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "own publicacoes insert" ON public.publicacoes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.videos_gerados v WHERE v.id = video_id AND v.user_id = auth.uid()));
CREATE POLICY "own publicacoes update" ON public.publicacoes FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 5) Pasta privada dos vídeos, uma por usuário
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('videos-hagoth', 'videos-hagoth', false, 104857600, ARRAY['video/mp4'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY "videos hagoth read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'videos-hagoth' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "videos hagoth insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'videos-hagoth' AND (storage.foldername(name))[1] = (auth.uid())::text);
CREATE POLICY "videos hagoth update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'videos-hagoth' AND (storage.foldername(name))[1] = (auth.uid())::text)
  WITH CHECK (bucket_id = 'videos-hagoth' AND (storage.foldername(name))[1] = (auth.uid())::text);
