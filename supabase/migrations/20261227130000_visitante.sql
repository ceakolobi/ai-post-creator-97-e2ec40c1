-- "Testar sem cadastro": visitante tem 1 dia, 2 posts e um teto diário somando todos os visitantes.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE visitante boolean := COALESCE(NEW.is_anonymous, false);
BEGIN
  INSERT INTO public.profiles (id, nome, email, telefone, nome_negocio)
  VALUES (
    NEW.id,
    CASE WHEN visitante THEN 'Visitante' ELSE COALESCE(NEW.raw_user_meta_data->>'nome', NEW.raw_user_meta_data->>'full_name', '') END,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'telefone',''),
    NULLIF(COALESCE(NEW.raw_user_meta_data->>'nome_negocio',''),'')
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'cliente') ON CONFLICT (user_id, role) DO NOTHING;
  IF NOT visitante AND EXISTS (SELECT 1 FROM public.admin_emails a WHERE lower(a.email) = lower(NEW.email)) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  INSERT INTO public.subscriptions (user_id, status, trial_started_at, trial_days, plano_ativo)
  VALUES (NEW.id, 'trial', now(), CASE WHEN visitante THEN 1 ELSE 7 END, CASE WHEN visitante THEN 'visitante' END)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.eh_visitante(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = _user_id AND plano_ativo = 'visitante')
$$;
REVOKE ALL ON FUNCTION private.eh_visitante(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION private.limite_posts(_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.has_role(_user_id, 'admin'::app_role) THEN -1
    ELSE COALESCE((
      SELECT CASE
        WHEN s.status IN ('cancelado','inativo','expirado','reembolsado') THEN 0
        WHEN s.status = 'trial' AND s.trial_started_at + make_interval(days => s.trial_days) <= now() THEN 0
        WHEN s.plano_ativo = 'visitante' THEN 2
        WHEN s.plano_ativo = 'agencia' THEN -1
        WHEN s.plano_ativo = 'profissional' THEN 200
        WHEN s.plano_ativo = 'essencial' THEN 80
        WHEN s.status = 'trial' THEN 10
        ELSE 0 END
      FROM public.subscriptions s WHERE s.user_id = _user_id), 0)
  END
$$;

-- Visitante não gera vídeo.
CREATE OR REPLACE FUNCTION private.limite_videos(_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.has_role(_user_id, 'admin'::app_role) THEN -1
    ELSE COALESCE((
      SELECT CASE
        WHEN s.status IN ('cancelado','inativo','expirado','reembolsado') THEN 0
        WHEN s.plano_ativo = 'visitante' THEN 0
        WHEN s.plano_ativo = 'agencia' THEN 60
        WHEN s.plano_ativo = 'profissional' THEN 12
        WHEN s.plano_ativo = 'essencial' THEN 4
        WHEN s.status = 'trial' AND s.trial_started_at + make_interval(days => s.trial_days) > now() THEN 1
        ELSE 0 END
      FROM public.subscriptions s WHERE s.user_id = _user_id), 0)
  END
$$;

CREATE OR REPLACE FUNCTION public.registrar_uso(p_tipo text, p_post_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  eu uuid := auth.uid();
  limite integer;
  visitante boolean;
  no_post integer;
  no_mes integer;
  hoje integer;
  inicio_mes timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
  inicio_dia timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';
BEGIN
  IF eu IS NULL THEN RAISE EXCEPTION 'SEM_LOGIN' USING ERRCODE = 'P0001'; END IF;
  IF p_tipo NOT IN ('post','edicao') THEN RAISE EXCEPTION 'TIPO_INVALIDO' USING ERRCODE = 'P0001'; END IF;
  IF p_tipo = 'edicao' AND NOT EXISTS (SELECT 1 FROM public.posts_gerados p WHERE p.id = p_post_id AND p.user_id = eu) THEN
    RAISE EXCEPTION 'POST_INVALIDO' USING ERRCODE = 'P0001';
  END IF;
  limite := private.limite_posts(eu);
  IF limite = 0 THEN RAISE EXCEPTION 'SEM_PLANO' USING ERRCODE = 'P0001'; END IF;
  visitante := private.eh_visitante(eu);
  -- Visitantes dividem a mesma trava, porque o teto diário soma todos eles.
  PERFORM pg_advisory_xact_lock(CASE WHEN visitante THEN 44 ELSE hashtextextended(eu::text, 43) END);

  IF limite > 0 THEN
    SELECT count(*), count(*) FILTER (WHERE post_id = p_post_id) INTO no_mes, no_post
    FROM public.uso_ia WHERE user_id = eu AND tipo = p_tipo AND created_at >= inicio_mes;
    IF p_tipo = 'post' THEN
      IF no_mes >= (CASE WHEN visitante THEN 3 ELSE limite * 2 END) THEN RAISE EXCEPTION 'COTA_POSTS' USING ERRCODE = 'P0001'; END IF;
    -- O total do mês impede criar posts vazios só para ganhar mais mudanças.
    ELSIF no_post >= (CASE WHEN visitante THEN 5 ELSE 10 END) OR no_mes >= limite * 10 THEN
      RAISE EXCEPTION 'COTA_EDICOES' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF visitante THEN
    SELECT count(*) INTO hoje FROM public.uso_ia u
    JOIN public.subscriptions s ON s.user_id = u.user_id AND s.plano_ativo = 'visitante'
    WHERE u.tipo = p_tipo AND u.created_at >= inicio_dia;
    IF hoje >= 60 THEN RAISE EXCEPTION 'TESTE_CHEIO' USING ERRCODE = 'P0001'; END IF;
  END IF;
  INSERT INTO public.uso_ia (user_id, tipo, post_id) VALUES (eu, p_tipo, CASE WHEN p_tipo = 'edicao' THEN p_post_id END);
END $$;
REVOKE ALL ON FUNCTION public.registrar_uso(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_uso(text, uuid) TO authenticated;

-- Visitante guarda no máximo 60 arquivos.
CREATE OR REPLACE FUNCTION private.pode_guardar_arquivo()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NOT private.eh_visitante(auth.uid())
    OR (SELECT count(*) FROM storage.objects o WHERE o.name LIKE auth.uid()::text || '/%') < 60
$$;
REVOKE ALL ON FUNCTION private.pode_guardar_arquivo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.pode_guardar_arquivo() TO authenticated;
DROP POLICY IF EXISTS "limite de arquivos do visitante" ON storage.objects;
CREATE POLICY "limite de arquivos do visitante" ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (private.pode_guardar_arquivo());
