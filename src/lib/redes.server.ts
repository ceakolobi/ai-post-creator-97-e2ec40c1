import type { Publicacao, RedeVideo } from "@/lib/video";

/** Publicação via Upload-Post. Cada usuário do Hagoth tem um perfil próprio e isolado. */
function base() {
  return (process.env["UPLOAD_POST_URL"] || "https://api.upload-post.com").replace(/\/+$/, "");
}

async function chamar(caminho: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}, ms = 30_000) {
  const chave = process.env["UPLOAD_POST_KEY"];
  if (!chave) throw new Error("A publicação nas redes ainda não foi ligada neste servidor.");
  const res = await fetch(base() + caminho, {
    method: init.method ?? "GET",
    headers: { Authorization: `Apikey ${chave}`, "content-type": "application/json", ...init.headers },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(ms),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, ok: res.ok, json };
}

export function perfilDe(userId: string) {
  return `hagoth_${userId.replace(/-/g, "")}`;
}

export async function redesConectadas(userId: string): Promise<RedeVideo[]> {
  const r = await chamar(`/api/uploadposts/users/${perfilDe(userId)}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error("Não conseguimos consultar as suas redes agora.");
  const contas = r.json["profile"]?.social_accounts ?? {};
  return (["instagram", "facebook", "youtube", "tiktok"] as const).filter((rede) => {
    const c = contas[rede];
    return c && typeof c === "object" && !c.reauth_required;
  });
}

export async function linkDeConexao(userId: string, voltarPara: string): Promise<string> {
  const username = perfilDe(userId);
  const criado = await chamar("/api/uploadposts/users", { method: "POST", body: { username } });
  if (!criado.ok && criado.status !== 409) {
    console.error("Upload-Post perfil:", criado.status, JSON.stringify(criado.json).slice(0, 300));
    throw new Error(
      criado.status === 403
        ? "O limite de contas do nosso serviço de publicação foi atingido. Avise o suporte."
        : "Não conseguimos preparar a conexão agora.",
    );
  }
  const r = await chamar("/api/uploadposts/users/generate-jwt", {
    method: "POST",
    body: {
      username,
      redirect_url: voltarPara,
      platforms: ["instagram", "facebook", "youtube", "tiktok"],
      language: "pt",
      connect_title: "Conectar redes ao Hagoth",
      redirect_button_text: "Voltar ao Hagoth",
      show_calendar: false,
    },
  });
  const url = r.json["access_url"];
  if (!r.ok || typeof url !== "string" || !url.startsWith("https://")) {
    throw new Error("Não conseguimos abrir a conexão das redes agora.");
  }
  return url;
}

export async function enviarPublicacao(p: {
  id: string;
  userId: string;
  redes: RedeVideo[];
  arquivo: { video: string } | { foto: string };
  titulo: string;
  legenda: string;
  agendadoPara: string | null;
}): Promise<{ jobId: string | null }> {
  const foto = "foto" in p.arquivo;
  const r = await chamar(
    foto ? "/api/upload_photos" : "/api/upload",
    {
      method: "POST",
      // O id da publicação evita postar duas vezes se o pedido for repetido.
      headers: { "Idempotency-Key": p.id },
      body: {
        user: perfilDe(p.userId),
        platform: p.redes,
        ...("foto" in p.arquivo
          ? { photos: [p.arquivo.foto], title: p.legenda.slice(0, 2200) }
          : {
              video: p.arquivo.video,
              title: p.redes.length === 1 && p.redes[0] === "youtube" ? p.titulo : p.legenda.slice(0, 2200),
              youtube_title: p.titulo.slice(0, 100),
              description: p.legenda,
            }),
        request_id: p.id,
        external_id: p.id,
        async_upload: true,
        ...(p.agendadoPara ? { scheduled_date: p.agendadoPara, timezone: "UTC" } : {}),
      },
    },
    60_000,
  );
  if (!r.ok || r.json["success"] === false) {
    console.error("Upload-Post envio:", r.status, JSON.stringify(r.json).slice(0, 300));
    throw new Error(
      r.status === 429
        ? "O limite de envios do mês do serviço de publicação foi atingido."
        : "A publicação não foi aceita. Confira se as redes estão conectadas.",
    );
  }
  return { jobId: typeof r.json["job_id"] === "string" ? r.json["job_id"] : null };
}

export async function consultarPublicacao(
  p: Pick<Publicacao, "id" | "job_id" | "agendado_para">,
): Promise<{ status: Publicacao["status"]; erro: string | null } | null> {
  const q = p.job_id ? `job_id=${encodeURIComponent(p.job_id)}` : `request_id=${p.id}`;
  const r = await chamar(`/api/uploadposts/status?${q}`);
  if (!r.ok) return null;
  const lista = Array.isArray(r.json["results"])
    ? (r.json["results"] as any[])
    : Object.entries(r.json["results"] ?? {}).map(([platform, v]) => ({ platform, ...(v as object) }));
  if (r.json["status"] === "completed") {
    const falhas = lista.filter((x: any) => x.success !== true).map((x: any) => String(x.platform));
    if (!lista.length) return { status: "erro", erro: "O serviço não confirmou a publicação." };
    if (!falhas.length) return { status: "publicado", erro: null };
    return {
      status: falhas.length === lista.length ? "erro" : "parcial",
      erro: `Não publicou em: ${falhas.join(", ")}`,
    };
  }
  if (r.json["status"] === "failed") return { status: "erro", erro: "A rede recusou a publicação." };
  return null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Pergunta ao serviço o resultado das publicações em aberto e guarda a resposta. */
export async function avancarPublicacoes(db: any, publicacoes: Publicacao[]) {
  const agora = Date.now();
  const abertas = publicacoes.filter(
    (x) => x.status === "enviando" || (x.status === "agendado" && x.agendado_para && new Date(x.agendado_para).getTime() < agora),
  );
  await Promise.all(
    abertas.slice(0, 10).map(async (pub) => {
      const novo = await consultarPublicacao(pub).catch(() => null);
      if (!novo) return;
      const { error } = await db.from("publicacoes").update(novo).eq("id", pub.id);
      if (!error) Object.assign(pub, novo);
    }),
  );
}

/** Registra, envia e guarda o resultado. Sem resposta não quer dizer que falhou: fica "enviando". */
export async function publicar(
  db: any,
  userId: string,
  p: {
    item: { video_id: string } | { post_id: string };
    redes: RedeVideo[];
    arquivo: { video: string } | { foto: string };
    titulo: string;
    legenda: string;
    agendadoPara: string | null;
  },
) {
  const { data: pub, error } = await db
    .from("publicacoes")
    .insert({ ...p.item, redes: p.redes, agendado_para: p.agendadoPara })
    .select("id")
    .single();
  if (error) throw new Error("Não conseguimos registrar a publicação.");
  try {
    const { jobId } = await enviarPublicacao({ id: pub.id, userId, ...p });
    await db.from("publicacoes").update({ status: p.agendadoPara ? "agendado" : "enviando", job_id: jobId }).eq("id", pub.id);
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") return;
    const erro = e instanceof Error ? e.message : "A publicação falhou.";
    await db.from("publicacoes").update({ status: "erro", erro }).eq("id", pub.id);
    throw new Error(erro);
  }
}

/** Valida horário e redes conectadas. Devolve por quantos segundos o arquivo precisa ficar acessível. */
export async function conferirPublicacao(userId: string, redes: RedeVideo[], agendadoPara: string | null) {
  const quando = agendadoPara ? new Date(agendadoPara).getTime() : null;
  if (quando !== null && (quando < Date.now() + 5 * 60_000 || quando > Date.now() + 90 * 86_400_000)) {
    throw new Error("Escolha um horário entre 5 minutos e 90 dias a partir de agora.");
  }
  const conectadas = await redesConectadas(userId);
  const faltando = redes.filter((r) => !conectadas.includes(r));
  if (faltando.length) throw new Error(`Conecte antes: ${faltando.join(", ")}.`);
  return Math.ceil(((quando ?? Date.now()) - Date.now()) / 1000) + 48 * 3600;
}
