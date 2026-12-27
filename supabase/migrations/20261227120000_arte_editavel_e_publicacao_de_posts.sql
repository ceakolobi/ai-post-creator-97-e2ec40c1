-- Arte em camadas (para mudar depois), controle de uso da IA e publicação de posts com foto.
ALTER TABLE public.posts_gerados ADD COLUMN IF NOT EXISTS arte jsonb;
ALTER TABLE public.posts_gerados DROP CONSTRAINT IF EXISTS posts_arte_tamanho;
ALTER TABLE public.posts_gerados ADD CONSTRAINT posts_arte_tamanho
  CHECK (arte IS NULL OR (jsonb_typeof(arte) = 'object' AND octet_length(arte::text) <= 8000));

-- O usuário não escreve aqui: só a função abaixo, que confere o limite antes.
CREATE TABLE public.uso_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('post','edicao')),
  post_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX uso_ia_user_idx ON public.uso_ia (user_id, tipo, created_at DESC);
CREATE INDEX uso_ia_post_idx ON public.uso_ia (post_id);
ALTER TABLE public.uso_ia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uso_ia FROM anon, authenticated;
GRANT SELECT ON public.uso_ia TO authenticated;
GRANT ALL ON public.uso_ia TO service_role;
CREATE POLICY "own uso select" ON public.uso_ia FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Mesmos limites de src/lib/plans.ts.
CREATE OR REPLACE FUNCTION private.limite_posts(_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.has_role(_user_id, 'admin'::app_role) THEN -1
    ELSE COALESCE((
      SELECT CASE
        WHEN s.status IN ('cancelado','inativo','expirado','reembolsado') THEN 0
        WHEN s.status = 'trial' AND s.trial_started_at + make_interval(days => s.trial_days) <= now() THEN 0
        WHEN s.plano_ativo = 'agencia' THEN -1
        WHEN s.plano_ativo = 'profissional' THEN 200
        WHEN s.plano_ativo = 'essencial' THEN 80
        WHEN s.status = 'trial' THEN 10
        ELSE 0 END
      FROM public.subscriptions s WHERE s.user_id = _user_id), 0)
  END
$$;
REVOKE ALL ON FUNCTION private.limite_posts(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.registrar_uso(p_tipo text, p_post_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE eu uuid := auth.uid(); limite integer; usados integer;
BEGIN
  IF eu IS NULL THEN RAISE EXCEPTION 'SEM_LOGIN' USING ERRCODE = 'P0001'; END IF;
  IF p_tipo NOT IN ('post','edicao') THEN RAISE EXCEPTION 'TIPO_INVALIDO' USING ERRCODE = 'P0001'; END IF;
  IF p_tipo = 'edicao' AND NOT EXISTS (SELECT 1 FROM public.posts_gerados p WHERE p.id = p_post_id AND p.user_id = eu) THEN
    RAISE EXCEPTION 'POST_INVALIDO' USING ERRCODE = 'P0001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(eu::text, 43));
  limite := private.limite_posts(eu);
  IF limite = 0 THEN RAISE EXCEPTION 'SEM_PLANO' USING ERRCODE = 'P0001'; END IF;
  IF limite > 0 AND p_tipo = 'post' THEN
    -- Conta tentativas: apagar posts do histórico não devolve a cota inteira.
    SELECT count(*) INTO usados FROM public.uso_ia
    WHERE user_id = eu AND tipo = 'post'
      AND created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
    IF usados >= limite * 2 THEN RAISE EXCEPTION 'COTA_POSTS' USING ERRCODE = 'P0001'; END IF;
  ELSIF limite > 0 THEN
    SELECT count(*) INTO usados FROM public.uso_ia WHERE user_id = eu AND tipo = 'edicao' AND post_id = p_post_id;
    IF usados >= 10 THEN RAISE EXCEPTION 'COTA_EDICOES' USING ERRCODE = 'P0001'; END IF;
  END IF;
  INSERT INTO public.uso_ia (user_id, tipo, post_id) VALUES (eu, p_tipo, CASE WHEN p_tipo = 'edicao' THEN p_post_id END);
END $$;
REVOKE ALL ON FUNCTION public.registrar_uso(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_uso(text, uuid) TO authenticated;

-- Uma publicação é de um vídeo ou de um post, nunca dos dois.
ALTER TABLE public.publicacoes ALTER COLUMN video_id DROP NOT NULL;
ALTER TABLE public.publicacoes ADD COLUMN post_id uuid REFERENCES public.posts_gerados(id) ON DELETE CASCADE;
ALTER TABLE public.publicacoes ADD CONSTRAINT publicacoes_um_item CHECK (num_nonnulls(video_id, post_id) = 1);
CREATE INDEX publicacoes_post_idx ON public.publicacoes (post_id);
GRANT INSERT (post_id) ON public.publicacoes TO authenticated;
DROP POLICY "own publicacoes insert" ON public.publicacoes;
CREATE POLICY "own publicacoes insert" ON public.publicacoes FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (video_id IS NULL OR EXISTS (SELECT 1 FROM public.videos_gerados v WHERE v.id = video_id AND v.user_id = auth.uid()))
    AND (post_id IS NULL OR EXISTS (SELECT 1 FROM public.posts_gerados p WHERE p.id = post_id AND p.user_id = auth.uid()))
  );
