/**
 * Texto e direção de arte pelo Claude (Sonnet). Troque o modelo pela variável CLAUDE_MODEL.
 * Com "formato", a resposta vem garantida no JSON pedido.
 */
export async function gerarTextoIA(prompt: string, formato?: Record<string, unknown>): Promise<string> {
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

/** Foto de fundo em base64 (JPEG). O Claude escreve o pedido; o desenho é do Pollinations. */
export async function gerarImagemIA(prompt: string): Promise<string | null> {
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1500))}?width=1080&height=1080&nologo=true&private=true&model=flux`;

  let ultimo: unknown;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
        throw new Error(`Pollinations imagem ${res.status}`);
      }
      return Buffer.from(await res.arrayBuffer()).toString("base64");
    } catch (e) {
      ultimo = e;
    }
  }
  throw ultimo;
}
