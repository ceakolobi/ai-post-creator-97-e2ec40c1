import { supabase } from "@/integrations/supabase/client";
import {
  FONTES,
  formaPadrao,
  imagemPadrao,
  textoPadrao,
  type Documento,
  type Layer,
} from "@/components/editor/editor-types";
import { quebrarLinhas, renderDocumento } from "@/components/editor/render";

export type ArtePost = {
  foto: string;
  titulo: string;
  subtitulo: string;
  posicao: "topo" | "base";
  cor: string;
  destaques: string[];
  evento: string[];
  cta: string;
};

const L = 1080;
const MARGEM = 80;
const LARGURA = L - MARGEM * 2;

/** Texto preto ou branco, o que tiver mais contraste com a cor. */
function corSobre(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.36 ? "#111111" : "#FFFFFF";
}

export function documentoDaArte(a: ArtePost): Documento {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const fonte = FONTES[0]!.id;
  type Bloco = { texto: string; tamanho: number; peso: number; linha: number; depois: number };
  const altura = (b: Bloco) => {
    ctx.font = `${b.peso} ${b.tamanho}px ${fonte}`;
    return quebrarLinhas(ctx, b.texto, LARGURA).length * b.tamanho * b.linha;
  };

  const blocos: Bloco[] = [
    { texto: a.titulo, tamanho: a.titulo.length > 38 ? 78 : a.titulo.length > 22 ? 92 : 108, peso: 800, linha: 1.08, depois: 20 },
  ];
  if (a.subtitulo) blocos.push({ texto: a.subtitulo, tamanho: 38, peso: 500, linha: 1.3, depois: 22 });
  for (const t of a.destaques.slice(0, 3)) blocos.push({ texto: `•  ${t}`, tamanho: 38, peso: 600, linha: 1.3, depois: 6 });
  for (const t of a.evento.slice(0, 3)) blocos.push({ texto: t, tamanho: 42, peso: 700, linha: 1.25, depois: 6 });

  // Respiro entre os destaques e os dados do evento.
  const antesDoEvento = blocos[blocos.length - a.evento.slice(0, 3).length - 1];
  if (a.evento.length && antesDoEvento) antesDoEvento.depois = 26;

  const alturaCta = a.cta ? 110 : 0;
  const total = blocos.reduce((s, b) => s + altura(b) + b.depois, 0) + alturaCta;
  // Se houver muito texto, tudo encolhe junto para nunca sair da arte.
  const escala = Math.min(1, (L - MARGEM * 2 - 40) / total);
  for (const b of blocos) b.tamanho = Math.round(b.tamanho * escala);
  const soma = blocos.reduce((s, b) => s + altura(b) + b.depois, 0) + alturaCta;

  const topo = a.posicao === "topo";
  let y = topo ? MARGEM + 40 : L - MARGEM - soma;
  const layers: Layer[] = [imagemPadrao(a.foto, { nome: "Foto" })];

  // Sombra em degradê atrás do texto, para ler bem sobre qualquer foto.
  const faixas = 60;
  const area = Math.min(L, soma + MARGEM * 2 + 200);
  for (let i = 0; i < faixas; i++) {
    // Faixas em pixels inteiros: sem emenda visível entre elas.
    const de = Math.round((i * area) / faixas);
    const ate = Math.round(((i + 1) * area) / faixas);
    layers.push(
      formaPadrao({
        nome: "Sombra",
        x: 0,
        w: L,
        h: ate - de,
        y: topo ? de : Math.round(L - area) + de,
        fill: "#07070C",
        radius: 0,
        opacity: 0.86 * Math.min(1, ((topo ? faixas - i : i + 1) / faixas) * 1.7),
        travado: true,
      }),
    );
  }

  layers.push(formaPadrao({ nome: "Detalhe", x: MARGEM, y: y - 34, w: 96, h: 10, radius: 5, fill: a.cor }));
  for (const b of blocos) {
    const h = altura(b);
    layers.push(
      textoPadrao({
        nome: b.texto.slice(0, 20),
        texto: b.texto,
        x: MARGEM,
        y,
        w: LARGURA,
        h,
        tamanho: b.tamanho,
        peso: b.peso,
        lineHeight: b.linha,
        alinhamento: "left",
        sombra: false,
      }),
    );
    y += h + b.depois;
  }
  if (a.cta) {
    ctx.font = `700 36px ${fonte}`;
    const w = Math.min(LARGURA, ctx.measureText(a.cta).width + 80);
    layers.push(formaPadrao({ nome: "Botão", x: MARGEM, y: y + 14, w, h: 84, radius: 42, fill: a.cor }));
    layers.push(
      textoPadrao({ nome: "CTA", texto: a.cta, x: MARGEM, y: y + 38, w, h: 44, tamanho: w === LARGURA ? 28 : 36, peso: 700, cor: corSobre(a.cor), sombra: false }),
    );
  }
  return { formato: "post-quadrado", fundo: "#0B0B12", fundoFim: "#0B0B12", fundoGradiente: false, layers };
}

/** Monta a arte, guarda na pasta do usuário e devolve o link. */
export async function montarArtePost(userId: string, arte: ArtePost): Promise<string> {
  await document.fonts?.ready;
  const canvas = await renderDocumento(documentoDaArte(arte));
  const blob = await new Promise<Blob>((ok, erro) =>
    canvas.toBlob((b) => (b ? ok(b) : erro(new Error("Arte vazia"))), "image/jpeg", 0.92),
  );
  const caminho = `${userId}/${crypto.randomUUID()}.jpg`;
  const pasta = supabase.storage.from("posts-instagram");
  const { error } = await pasta.upload(caminho, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  const { data, error: e2 } = await pasta.createSignedUrl(caminho, 60 * 60 * 24 * 365 * 5);
  if (e2 || !data) throw e2 ?? new Error("Sem link da arte");
  return data.signedUrl;
}
