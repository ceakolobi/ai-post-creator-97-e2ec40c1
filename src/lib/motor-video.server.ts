import { createHmac, timingSafeEqual } from "crypto";

/**
 * Cliente do motor de vídeo: MoneyPrinterTurbo (MIT, © 2024 Harry),
 * https://github.com/harry0703/MoneyPrinterTurbo
 * Roda em serviço separado, na rede interna, sempre com chave.
 */
function cfg() {
  const url = process.env["MOTOR_VIDEO_URL"];
  const chave = process.env["MOTOR_VIDEO_KEY"];
  if (!url || !chave) throw new Error("O gerador de vídeos ainda não foi ligado neste servidor.");
  return { url: url.replace(/\/+$/, ""), chave };
}

async function chamar(caminho: string, init: RequestInit = {}, limiteMs = 20_000) {
  const { url, chave } = cfg();
  return fetch(url + caminho, {
    ...init,
    headers: { "content-type": "application/json", "x-api-key": chave },
    signal: AbortSignal.timeout(limiteMs),
  });
}

/** A referência é assinada com o dono: ninguém consegue apontar para o vídeo de outro usuário. */
function assinar(tarefa: string, userId: string) {
  return createHmac("sha256", cfg().chave).update(`${userId}:${tarefa}`).digest("hex");
}
export function criarRef(tarefa: string, userId: string) {
  return `${tarefa}.${assinar(tarefa, userId)}`;
}
export function lerRef(ref: string | null, userId: string): string | null {
  const [tarefa, assinatura] = (ref ?? "").split(".");
  if (!tarefa || !assinatura || !/^[0-9a-f-]{36}$/.test(tarefa)) return null;
  const a = Buffer.from(assinatura);
  const b = Buffer.from(assinar(tarefa, userId));
  return a.length === b.length && timingSafeEqual(a, b) ? tarefa : null;
}

export async function iniciarVideo(p: { tema: string; roteiro: string; termos: string[]; voz: string }) {
  const res = await chamar("/api/v1/videos", {
    method: "POST",
    body: JSON.stringify({
      video_subject: p.tema,
      video_script: p.roteiro,
      video_terms: p.termos,
      video_aspect: "9:16",
      video_source: "pixabay",
      video_clip_duration: 4,
      video_count: 1,
      video_language: "pt-BR",
      voice_name: p.voz,
      bgm_type: "random",
      bgm_volume: 0.15,
      subtitle_enabled: true,
      subtitle_position: "two_thirds_bottom",
      font_name: "BeVietnamPro-Bold.ttf",
      font_size: 64,
      stroke_width: 2,
    }),
  });
  if (res.status === 429) throw new Error("Há muitos vídeos na fila agora. Tente em alguns minutos.");
  const json = (await res.json().catch(() => null)) as { data?: { task_id?: string } } | null;
  const tarefa = json?.data?.task_id;
  if (!res.ok || !tarefa) {
    console.error("Motor de vídeo recusou a tarefa:", res.status, JSON.stringify(json)?.slice(0, 300));
    throw new Error("O gerador de vídeos não respondeu. Tente novamente.");
  }
  return tarefa;
}

export type EstadoMotor =
  | { fase: "gerando"; progresso: number }
  | { fase: "erro" }
  | { fase: "pronto"; caminho: string };

export async function consultarVideo(tarefa: string): Promise<EstadoMotor> {
  const res = await chamar(`/api/v1/tasks/${tarefa}`);
  if (res.status === 404) return { fase: "erro" };
  if (!res.ok) throw new Error(`Motor de vídeo ${res.status}`);
  const { data } = (await res.json()) as { data?: { state?: number; progress?: number; videos?: string[] } };
  if (data?.state === -1) return { fase: "erro" };
  if (data?.state === 1) {
    const video = data.videos?.[0];
    if (!video) return { fase: "erro" };
    // Só o caminho interessa: o endereço é sempre o do nosso motor.
    return { fase: "pronto", caminho: new URL(video, "http://motor").pathname };
  }
  return { fase: "gerando", progresso: Math.min(99, Number(data?.progress ?? 0)) };
}

export async function baixarVideo(caminho: string): Promise<Uint8Array> {
  if (!caminho.startsWith("/tasks/")) throw new Error("Caminho de vídeo inválido.");
  const res = await chamar(caminho, {}, 120_000);
  if (!res.ok) throw new Error(`Download do vídeo ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}
