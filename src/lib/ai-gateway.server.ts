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

type FotoPixabay = { id: number; tags: string; webformatURL: string; largeImageURL: string };
export type FotoEscolhida = { b64: string; tipo: string; focoX: number; focoY: number };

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

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type FotoBaixada = { b64: string; tipo: string };

// Todos os usuários dividem uma fila só: o Pixabay recusa (429) quem pede várias fotos juntas.
const INTERVALO_MS = 1_500;
const ESPERA_MAXIMA_MS = 45_000;
let fila: Promise<unknown> = Promise.resolve();
let pausaAte = 0;
/** Últimas fotos baixadas, para reaproveitar em vez de pedir de novo. */
const baixadas = new Map<number, FotoBaixada>();

function baixar(foto: FotoPixabay): Promise<FotoBaixada> {
  const guardada = baixadas.get(foto.id);
  if (guardada) return Promise.resolve(guardada);
  const chegou = Date.now();
  const vez = fila.then(async () => {
    const pronta = baixadas.get(foto.id);
    if (pronta) return pronta;
    if (Date.now() - chegou > ESPERA_MAXIMA_MS) throw new Error("Fila de fotos cheia");
    const nova = await buscarFoto(foto.largeImageURL);
    if (baixadas.size >= 60) baixadas.delete(baixadas.keys().next().value!);
    baixadas.set(foto.id, nova);
    return nova;
  });
  // Quem usou a rede deixa um respiro para o próximo; um erro não trava a fila.
  fila = vez.then(() => esperar(INTERVALO_MS), () => (Date.now() < pausaAte ? undefined : esperar(INTERVALO_MS)));
  return vez;
}

async function buscarFoto(url: string): Promise<FotoBaixada> {
  const { hostname, protocol } = new URL(url);
  if (protocol !== "https:" || !/(^|\.)pixabay\.com$/.test(hostname))
    throw new Error("Endereço de foto inesperado");
  for (let tentativa = 0; ; tentativa++) {
    if (Date.now() < pausaAte) throw new Error("Pixabay pediu pausa");
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    const tipo = res.headers.get("content-type")?.split(";")[0] ?? "";
    if (res.ok && tipo.startsWith("image/"))
      return { b64: Buffer.from(await res.arrayBuffer()).toString("base64"), tipo };
    await res.body?.cancel();
    if (res.status !== 429) throw new Error(`Foto ${res.status}`);
    // Respeita o tempo pedido pelo Pixabay. Se insistir, ninguém tenta de novo por um tempo.
    const pedido = Number(res.headers.get("retry-after")) || 4;
    if (pedido > 15 || tentativa >= 1) {
      pausaAte = Date.now() + Math.min(Math.max(pedido, 60), 3600) * 1000;
      throw new Error(`Foto 429, pausa de ${Math.max(pedido, 60)}s`);
    }
    await esperar(pedido * 1000);
  }
}

const inteiro = { type: "integer" };
const FORMATO_ORDEM = {
  type: "object",
  additionalProperties: false,
  required: ["melhores"],
  properties: { melhores: { type: "array", items: inteiro } },
};
const FORMATO_FOCO = {
  type: "object",
  additionalProperties: false,
  required: ["serve", "assunto_x", "assunto_y"],
  properties: { serve: { type: "boolean" }, assunto_x: inteiro, assunto_y: inteiro },
};

/** Busca fotos reais; o Claude escolhe pela descrição e depois confere a foto baixada. */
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
  let ordem = fotos
    .slice(0, 24)
    .map((f) => ({ f, o: Math.random() }))
    .sort((a, b) => a.o - b.o)
    .slice(0, 12)
    .map((x) => x.f);
  try {
    const { melhores } = JSON.parse(
      await gerarTextoIA(
        `Escolha as 2 fotos que melhor combinam com este post de Instagram, pela descrição: ${assunto}
${ordem.map((f, i) => `${i + 1}. ${f.tags}`).join("\n")}
Responda "melhores" com os números, da melhor para a pior.`,
        FORMATO_ORDEM,
      ),
    ) as { melhores: number[] };
    const escolhidas = melhores.map((n) => ordem[n - 1]).filter((f): f is FotoPixabay => !!f);
    ordem = [...new Set([...escolhidas, ...ordem])];
  } catch (e) {
    console.error("Escolha da foto pela IA falhou, seguindo com a primeira:", e);
  }

  let guardada: FotoEscolhida | null = null;
  let ultimo: unknown;
  // Se o Pixabay recusar, uma foto do mesmo assunto que já temos entra no lugar.
  const jaTemos = fotos.filter((f) => baixadas.has(f.id) && !ordem.slice(0, 2).includes(f)).slice(0, 1);
  for (const candidata of [...ordem.slice(0, 2), ...jaTemos]) {
    let foto: FotoBaixada;
    try {
      foto = await baixar(candidata);
    } catch (e) {
      ultimo = e;
      continue;
    }
    const pronta: FotoEscolhida = { ...foto, focoX: 0.5, focoY: 0.45 };
    try {
      const r = JSON.parse(
        await gerarTextoIA(
          [
            { type: "image", source: { type: "base64", media_type: foto.tipo, data: foto.b64 } },
            {
              type: "text",
              text: `Esta foto vai no post de Instagram: ${assunto}
"serve": false só se ela não combinar com o post ou tiver textos, logotipos ou marcas em destaque.
"assunto_x" e "assunto_y": onde fica o centro do rosto ou do objeto principal, em porcentagem de 0 a 100, a partir do canto de cima à esquerda.`,
            },
          ],
          FORMATO_FOCO,
        ),
      ) as { serve: boolean; assunto_x: number; assunto_y: number };
      const parte = (v: number) => Math.min(100, Math.max(0, v)) / 100;
      pronta.focoX = parte(r.assunto_x);
      pronta.focoY = parte(r.assunto_y);
      if (r.serve) return pronta;
    } catch (e) {
      console.error("Conferência da foto pela IA falhou, usando a foto mesmo assim:", e);
      return pronta;
    }
    guardada ??= pronta;
  }
  if (guardada) return guardada;
  throw ultimo;
}

/** Fundo em degradê na cor da marca, para o post nunca sair sem arte. */
export async function fundoReserva(cor: string): Promise<FotoEscolhida> {
  const { deflateSync, crc32 } = await import("node:zlib");
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16)) as [number, number, number];
  const W = 1080;
  const H = 1350;
  const cru = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) {
    const linha = y * (W * 3 + 1);
    for (let x = 0; x < W; x++) {
      const brilho = Math.max(0, 1 - Math.hypot(x - W * 0.78, y - H * 0.22) / 900);
      // O pontilhado leve evita faixas no degradê.
      const k = 0.3 + 0.75 * brilho * brilho + ((x * 7 + y * 13) % 5) / 900;
      const p = linha + 1 + x * 3;
      cru[p] = Math.min(255, r * k + 12);
      cru[p + 1] = Math.min(255, g * k + 12);
      cru[p + 2] = Math.min(255, b * k + 16);
    }
  }
  const bloco = (nome: string, dados: Buffer) => {
    const corpo = Buffer.concat([Buffer.from(nome), dados]);
    const tam = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(corpo));
    return Buffer.concat([tam, corpo, crc]);
  };
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(W, 0);
  cab.writeUInt32BE(H, 4);
  cab.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco("IHDR", cab),
    bloco("IDAT", deflateSync(cru)),
    bloco("IEND", Buffer.alloc(0)),
  ]);
  return { b64: png.toString("base64"), tipo: "image/png", focoX: 0.5, focoY: 0.45 };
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
      const tipo = res.headers.get("content-type")!.split(";")[0]!;
      return { b64: Buffer.from(await res.arrayBuffer()).toString("base64"), tipo, focoX: 0.5, focoY: 0.45 };
    } catch (e) {
      ultimo = e;
    }
  }
  throw ultimo;
}
