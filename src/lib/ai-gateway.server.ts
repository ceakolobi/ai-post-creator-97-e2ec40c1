/**
 * Texto e direção de arte pelo Claude (Sonnet). Troque o modelo pela variável CLAUDE_MODEL.
 * Com "formato", a resposta vem garantida no JSON pedido.
 */
export async function gerarTextoIA(
  prompt: string | Array<Record<string, unknown>>,
  formato?: Record<string, unknown>,
): Promise<string> {
  const key = process.env["ANTHROPIC_API_KEY"];
  if (!key) throw new Error("ANTHROPIC_API_KEY ausente no servidor.");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env["CLAUDE_MODEL"] || "claude-sonnet-5-6",
      // O limite inclui o raciocínio do modelo; esforço baixo basta para posts e roteiros.
      max_tokens: 8000,
      output_config: {
        effort: "low",
        ...(formato ? { format: { type: "json_schema", schema: formato } } : {}),
      },
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    // A Anthropic avisa falta de saldo com 400 + "credit balance".
    const semSaldo = res.status === 402 || body.includes("credit balance");
    throw new Error(`Claude texto ${semSaldo ? 402 : res.status}: ${body.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    stop_reason?: string;
    content?: Array<{ type?: string; text?: string }>;
  };
  const texto = json.content?.filter((b) => b.type === "text").at(-1)?.text;
  if (json.stop_reason !== "end_turn" || !texto) {
    throw new Error(`Claude texto: resposta incompleta (${json.stop_reason ?? "sem motivo"})`);
  }
  return texto;
}

type FotoPixabay = { id: number; webformatURL: string; largeImageURL: string };
export type FotoEscolhida = { b64: string; focoX: number; focoY: number };

// O Pixabay pede para guardar cada busca por 24 horas.
const buscas = new Map<string, { ate: number; fotos: FotoPixabay[] }>();

async function buscarPixabay(key: string, termo: string, emPe: boolean): Promise<FotoPixabay[]> {
  const q = termo
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  if (!q) return [];
  const chave = `${emPe}|${q}`;
  const guardada = buscas.get(chave);
  if (guardada && guardada.ate > Date.now()) return guardada.fotos;

  const params = new URLSearchParams({
    key,
    q,
    lang: "en",
    image_type: "photo",
    safesearch: "true",
    orientation: emPe ? "vertical" : "horizontal",
    min_width: emPe ? "900" : "1200",
    min_height: emPe ? "1200" : "800",
    per_page: "30",
  });
  const res = await fetch(`https://pixabay.com/api/?${params}`, {
    signal: AbortSignal.timeout(20_000),
  });
  // A mensagem nunca leva o endereço, que contém a chave.
  if (!res.ok) throw new Error(`Pixabay ${res.status}`);
  const fotos = ((await res.json()) as { hits?: FotoPixabay[] }).hits ?? [];
  if (buscas.size > 500) buscas.clear();
  buscas.set(chave, { ate: Date.now() + 86_400_000, fotos });
  return fotos;
}

async function baixar(url: string): Promise<{ b64: string; tipo: string }> {
  const { hostname, protocol } = new URL(url);
  if (protocol !== "https:" || !/(^|\.)pixabay\.com$/.test(hostname))
    throw new Error("Endereço de foto inesperado");
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const tipo = res.headers.get("content-type")?.split(";")[0] ?? "";
  if (!res.ok || !tipo.startsWith("image/")) throw new Error(`Foto ${res.status}`);
  return { b64: Buffer.from(await res.arrayBuffer()).toString("base64"), tipo };
}

const FORMATO_ESCOLHA = {
  type: "object",
  additionalProperties: false,
  required: ["foto", "assunto_x", "assunto_y"],
  properties: {
    foto: { type: "integer" },
    assunto_x: { type: "integer" },
    assunto_y: { type: "integer" },
  },
};

/** Busca fotos reais e pede ao Claude, que vê as opções, a melhor e onde está o assunto nela. */
async function escolherFotoReal(
  key: string,
  termos: string[],
  assunto: string,
  emPe: boolean,
): Promise<FotoEscolhida | null> {
  let fotos: FotoPixabay[] = [];
  // Primeiro na posição ideal; se faltar foto, na outra. O corte resolve o resto.
  busca: for (const posicao of [emPe, !emPe]) {
    for (const termo of termos) {
      const achadas = await buscarPixabay(key, termo, posicao);
      if (achadas.length > fotos.length) fotos = achadas;
      if (fotos.length >= 3) break busca;
    }
  }
  if (!fotos.length) return null;

  // Sorteia entre as mais relevantes, para dois posts do mesmo assunto não saírem iguais.
  const candidatas = fotos
    .slice(0, 18)
    .map((f) => ({ f, o: Math.random() }))
    .sort((a, b) => a.o - b.o)
    .slice(0, 6)
    .map((x) => x.f);

  let escolhida = candidatas[0]!;
  let focoX = 0.5;
  let focoY = 0.45;
  try {
    const miniaturas = await Promise.all(
      candidatas.map((f) => baixar(f.webformatURL.replace("_640", "_340"))),
    );
    const resposta = JSON.parse(
      await gerarTextoIA(
        [
          ...miniaturas.flatMap((m, i) => [
            { type: "text", text: `Foto ${i + 1}:` },
            { type: "image", source: { type: "base64", media_type: m.tipo, data: m.b64 } },
          ]),
          {
            type: "text",
            text: `Escolha a foto que melhor combina com este post de Instagram: ${assunto}
${emPe ? "A foto ocupa a arte inteira e o texto cobre a parte de baixo: prefira fotos com o assunto do meio para cima." : "A foto aparece em um quadro sem texto por cima: prefira fotos com o assunto claro e bem enquadrado."}
Evite fotos com textos, logotipos ou marcas.
Responda "foto" com o número. "assunto_x" e "assunto_y" dizem onde fica o centro do rosto ou do objeto principal na foto escolhida, em porcentagem de 0 a 100, a partir do canto de cima à esquerda.`,
          },
        ],
        FORMATO_ESCOLHA,
      ),
    ) as { foto: number; assunto_x: number; assunto_y: number };
    if (candidatas[resposta.foto - 1]) {
      escolhida = candidatas[resposta.foto - 1]!;
      const parte = (v: number) => Math.min(100, Math.max(0, v)) / 100;
      focoX = parte(resposta.assunto_x);
      focoY = parte(resposta.assunto_y);
    }
  } catch (e) {
    console.error("Escolha da foto pela IA falhou, seguindo com a primeira:", e);
  }
  return { b64: (await baixar(escolhida.largeImageURL)).b64, focoX, focoY };
}

/** Foto de fundo do post em base64: foto real do Pixabay ou, sem a chave dele, imagem do Pollinations. */
export async function gerarImagemIA(p: {
  prompt: string;
  termos: string[];
  assunto: string;
  emPe: boolean;
}): Promise<FotoEscolhida | null> {
  const key = process.env["PIXABAY_API_KEY"];
  if (key) return escolherFotoReal(key, p.termos, p.assunto, p.emPe);

  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(p.prompt.slice(0, 1500))}?width=1080&height=1080&nologo=true&private=true&model=flux`;

  let ultimo: unknown;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
        throw new Error(`Pollinations imagem ${res.status}`);
      }
      return { b64: Buffer.from(await res.arrayBuffer()).toString("base64"), focoX: 0.5, focoY: 0.45 };
    } catch (e) {
      ultimo = e;
    }
  }
  throw ultimo;
}
