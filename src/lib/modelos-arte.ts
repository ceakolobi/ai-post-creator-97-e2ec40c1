/**
 * Modelos de arte do Hagoth (4:5, 1080 x 1350).
 *
 * A ideia de separar "estilo" de "encaixe" e de trocar tudo por uma cor só vem do
 * Slyd (https://github.com/venukumaraitech/slyd), MIT, (c) 2026 Venu Kumar Mutyala
 * and Slyd contributors. Os desenhos abaixo são nossos.
 */
import {
  formaPadrao,
  imagemPadrao,
  textoPadrao,
  type Documento,
  type Layer,
} from "@/components/editor/editor-types";
import { quebrarLinhas } from "@/components/editor/render";
import type { IdModelo } from "@/lib/nichos-arte";

export type DadosArte = {
  foto: string;
  /** Onde está o assunto da foto, de 0 a 1, para o corte não pegar o rosto. */
  focoX?: number;
  focoY?: number;
  etiqueta: string;
  titulo: string;
  subtitulo: string;
  destaques: string[];
  evento: string[];
  cta: string;
  marca: string;
  cor: string;
};

const L = 1080;
const A = 1350;
const M = 84;

const ANTON = "Anton, Impact, sans-serif";
const PLAYFAIR = "'Playfair Display', Georgia, serif";
const POPPINS = "Poppins, Inter, sans-serif";
const ESCURO = "#121316";

function luz(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contraste(a: string, b: string) {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}
function misturar(a: string, b: string, t: number) {
  return `#${[1, 3, 5]
    .map((i) => {
      const p = parseInt(a.slice(i, i + 2), 16);
      const q = parseInt(b.slice(i, i + 2), 16);
      return Math.round(p + (q - p) * t).toString(16).padStart(2, "0");
    })
    .join("")}`;
}
const sobre = (fundo: string) => (contraste(ESCURO, fundo) >= contraste("#FFFFFF", fundo) ? ESCURO : "#FFFFFF");
/** Letra de botão é grande e grossa: branco vale a partir de 3:1. */
const sobreBotao = (fundo: string) => (contraste("#FFFFFF", fundo) >= 3 ? "#FFFFFF" : ESCURO);
/** Clareia ou escurece a cor da marca até ela ser legível sobre o fundo. */
function legivel(cor: string, fundo: string) {
  const alvo = luz(fundo) > 0.3 ? "#000000" : "#FFFFFF";
  for (let t = 0; t <= 1; t += 0.05) {
    const c = misturar(cor, alvo, t);
    if (contraste(c, fundo) >= 4.5) return c;
  }
  return alvo;
}

type Texto = {
  tipo: "texto";
  texto: string;
  max: number;
  fonte: string;
  peso: number;
  cor: string;
  linha: number;
  maiusculas?: boolean;
  titulo?: boolean;
  depois: number;
};
type Bloco =
  | Texto
  | { tipo: "barra"; cor: string; w: number; h: number; depois: number }
  | { tipo: "botao"; texto: string; cor: string; corTexto: string; depois: number };

type Alinhamento = "left" | "center";

/** Empilha os blocos numa caixa e encolhe o que for preciso para caber. */
function pilha(
  blocos: Bloco[],
  caixa: { x: number; y: number; w: number; h: number },
  opcoes: { alinhar?: Alinhamento; vertical?: "topo" | "meio" | "base" } = {},
): { layers: Layer[]; topo: number; fim: number } {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const alinhar = opcoes.alinhar ?? "left";
  const medir = (b: Bloco, k: number) => {
    if (b.tipo === "barra") return { h: b.h, tamanho: 0 };
    if (b.tipo === "botao") {
      ctx.font = `600 34px ${POPPINS}`;
      const tamanho = Math.max(28, Math.min(34, Math.floor((34 * (caixa.w - 72)) / ctx.measureText(b.texto).width)));
      ctx.font = `600 ${tamanho}px ${POPPINS}`;
      return { h: 48 + quebrarLinhas(ctx, b.texto, caixa.w - 64).length * 40, tamanho };
    }
    const texto = b.maiusculas ? b.texto.toUpperCase() : b.texto;
    let tamanho = Math.max(26, Math.round(b.max * k));
    ctx.font = `${b.peso} ${tamanho}px ${b.fonte}`;
    // Nenhuma palavra pode ser mais larga que a caixa.
    const maior = Math.max(...texto.split(/\s+/).map((p) => ctx.measureText(p).width));
    if (maior > caixa.w) {
      tamanho = Math.floor((tamanho * caixa.w) / maior);
      ctx.font = `${b.peso} ${tamanho}px ${b.fonte}`;
    }
    return { h: quebrarLinhas(ctx, texto, caixa.w).length * tamanho * b.linha, tamanho };
  };
  const total = (kt: number, ko: number) =>
    blocos.reduce(
      (s, b, i) =>
        s + medir(b, b.tipo === "texto" && b.titulo ? kt : ko).h + (i < blocos.length - 1 ? b.depois : 0),
      0,
    );
  // Primeiro encolhe o título, depois o resto.
  let kt = 1;
  let ko = 1;
  while (total(kt, ko) > caixa.h && kt > 0.5) kt -= 0.03;
  while (total(kt, ko) > caixa.h && ko > 0.6) {
    ko -= 0.04;
    kt = Math.max(0.35, kt - 0.02);
  }
  const altura = total(kt, ko);
  const topo =
    opcoes.vertical === "base"
      ? caixa.y + caixa.h - altura
      : opcoes.vertical === "meio"
        ? caixa.y + (caixa.h - altura) / 2
        : caixa.y;
  let y = topo;
  const layers: Layer[] = [];
  for (const b of blocos) {
    const m = medir(b, b.tipo === "texto" && b.titulo ? kt : ko);
    if (b.tipo === "barra") {
      const x = alinhar === "center" ? caixa.x + (caixa.w - b.w) / 2 : caixa.x;
      layers.push(formaPadrao({ nome: "Detalhe", x, y, w: b.w, h: b.h, radius: 0, fill: b.cor }));
    } else if (b.tipo === "botao") {
      ctx.font = `600 ${m.tamanho}px ${POPPINS}`;
      const linhas = quebrarLinhas(ctx, b.texto, caixa.w - 64);
      const w = Math.min(caixa.w, Math.max(...linhas.map((t) => ctx.measureText(t).width)) + 88);
      const x = alinhar === "center" ? caixa.x + (caixa.w - w) / 2 : caixa.x;
      layers.push(formaPadrao({ nome: "Botão", x, y, w, h: m.h, radius: 44, fill: b.cor }));
      layers.push(
        textoPadrao({ nome: "Chamada", texto: linhas.join("\n"), x, y: y + 24 + (40 - m.tamanho) / 2 + m.tamanho * 0.06, w, h: linhas.length * 40, tamanho: m.tamanho, lineHeight: 40 / m.tamanho, peso: 600, fonte: POPPINS, cor: b.corTexto, sombra: false }),
      );
    } else {
      layers.push(
        textoPadrao({
          nome: b.titulo ? "Título" : b.texto.slice(0, 20),
          texto: b.texto,
          x: caixa.x,
          y,
          w: caixa.w,
          h: m.h,
          tamanho: m.tamanho,
          peso: b.peso,
          fonte: b.fonte,
          cor: b.cor,
          lineHeight: b.linha,
          alinhamento: alinhar,
          maiusculas: !!b.maiusculas,
          sombra: false,
        }),
      );
    }
    y += m.h + b.depois;
  }
  return { layers, topo, fim: topo + altura };
}

const foto = (d: DadosArte, x: number, y: number, w: number, h: number, radius = 0, alvoY = 0.5): Layer =>
  imagemPadrao(d.foto, { nome: "Foto", x, y, w, h, radius, cobrir: true, focoX: d.focoX ?? 0.5, focoY: d.focoY ?? 0.45, alvoY });
const bloco = (nome: string, x: number, y: number, w: number, h: number, fill: string, radius = 0, opacity = 1): Layer =>
  formaPadrao({ nome, x, y, w, h, fill, radius, opacity });

const sombra = (de: number, ate: number): Layer =>
  formaPadrao({ nome: "Sombra", x: 0, y: Math.round(de), w: L, h: Math.round(ate - de), radius: 0, fill: "#07070C", opacity: 0.9, degrade: true });

type Estilo = { fonte: string; peso: number; max: number; linha: number; maiusculas?: boolean };
function conteudo(d: DadosArte, e: Estilo, c: { titulo: string; texto: string; detalhe: string; botao: string }, extra: { etiqueta?: boolean } = {}): Bloco[] {
  const t = (texto: string, max: number, peso: number, cor: string, depois: number): Texto => ({ tipo: "texto", texto, max, peso, cor, linha: 1.32, fonte: POPPINS, depois });
  const b: Bloco[] = [];
  if (extra.etiqueta !== false && d.etiqueta) b.push({ ...t(d.etiqueta, 28, 600, c.detalhe, e.fonte === ANTON ? 44 : 18), maiusculas: true });
  b.push({ tipo: "texto", titulo: true, texto: d.titulo, max: e.max, peso: e.peso, fonte: e.fonte, linha: e.linha, maiusculas: e.maiusculas ?? false, cor: c.titulo, depois: 26 });
  if (d.subtitulo) b.push(t(d.subtitulo, 36, 400, c.texto, 28));
  d.destaques.slice(0, 3).forEach((x, i, l) => b.push(t(`✓  ${x}`, 34, 500, c.titulo, i === l.length - 1 ? 28 : 8)));
  d.evento.slice(0, 3).forEach((x, i, l) => b.push(t(x, 36, 600, c.titulo, i === l.length - 1 ? 28 : 4)));
  if (d.cta) b.push({ tipo: "botao", texto: d.cta, cor: c.botao, corTexto: sobreBotao(c.botao), depois: 0 });
  return b;
}

const assinatura = (d: DadosArte, x: number, y: number, w: number, cor: string, alinhamento: "left" | "center" | "right" = "left"): Layer[] =>
  d.marca ? [textoPadrao({ nome: "Marca", texto: d.marca, x, y, w, h: 40, tamanho: 28, peso: 600, fonte: POPPINS, cor, alinhamento, sombra: false })] : [];

const doc = (fundo: string, layers: Layer[]): Documento => ({ formato: "post-retrato", fundo, fundoFim: fundo, fundoGradiente: false, layers });

export type ModeloArte = { id: IdModelo; nome: string; quando: string; criar: (d: DadosArte) => Documento };

export const MODELOS: ModeloArte[] = [
  {
    id: "cinema",
    nome: "Cinema",
    quando: "foto forte e frase curta de impacto",
    criar: (d) => {
      const p = pilha(conteudo(d, { fonte: ANTON, peso: 400, max: 148, linha: 1.12, maiusculas: true }, { titulo: "#FFFFFF", texto: "#E6E6EA", detalhe: legivel(d.cor, "#15151B"), botao: d.cor }), { x: M, y: 420, w: L - M * 2, h: A - 420 - M }, { vertical: "base" });
      return doc("#07070C", [foto(d, 0, 0, L, A, 0, 0.32), sombra(Math.max(0, p.topo - 260), A), ...p.layers]);
    },
  },
  {
    id: "editorial",
    nome: "Editorial",
    quando: "marca elegante: estética, moda, saúde, advocacia",
    criar: (d) => {
      const f = "#F5F0E8";
      const p = pilha(conteudo(d, { fonte: PLAYFAIR, peso: 500, max: 92, linha: 1.12 }, { titulo: "#1E1B18", texto: "#5A524A", detalhe: legivel(d.cor, f), botao: d.cor }), { x: M, y: 760, w: L - M * 2, h: A - 760 - 64 }, { vertical: "meio" });
      return doc(f, [foto(d, 48, 48, L - 96, 650, 4), ...p.layers]);
    },
  },
  {
    id: "bloco",
    nome: "Bloco de cor",
    quando: "marca de cor forte, aviso ou serviço",
    criar: (d) => {
      const t = sobre(d.cor);
      const p = pilha(conteudo(d, { fonte: POPPINS, peso: 800, max: 92, linha: 1.08 }, { titulo: t, texto: t, detalhe: t, botao: t }), { x: M, y: 730, w: L - M * 2, h: A - 730 - 70 }, { vertical: "meio" });
      return doc(d.cor, [foto(d, 0, 0, L, 660), ...p.layers]);
    },
  },
  {
    id: "cartao",
    nome: "Cartão",
    quando: "foto que precisa aparecer inteira e texto explicativo",
    criar: (d) => {
      const p = pilha(conteudo(d, { fonte: POPPINS, peso: 700, max: 72, linha: 1.12 }, { titulo: "#16171B", texto: "#55575F", detalhe: legivel(d.cor, "#FFFFFF"), botao: d.cor }), { x: 116, y: 560, w: L - 232, h: A - 560 - 116 }, { vertical: "base" });
      return doc("#FFFFFF", [foto(d, 0, 0, L, A, 0, 0.32), bloco("Cartão", 56, p.topo - 60, L - 112, p.fim - p.topo + 120, "#FFFFFF", 36), ...p.layers]);
    },
  },
  {
    id: "moldura",
    nome: "Moldura",
    quando: "frase inspiradora, convite ou data comemorativa",
    criar: (d) => {
      const p = pilha(conteudo(d, { fonte: PLAYFAIR, peso: 500, max: 112, linha: 1.1 }, { titulo: "#FFFFFF", texto: "#F0EFEC", detalhe: "#FFFFFF", botao: d.cor }), { x: 140, y: 170, w: L - 280, h: A - 340 }, { alinhar: "center", vertical: "meio" });
      const q = 52;
      const linha = (x: number, y: number, w: number, h: number) => bloco("Moldura", x, y, w, h, "#FFFFFF", 0, 0.85);
      return doc("#07070C", [foto(d, 0, 0, L, A, 0, 0.32), bloco("Véu", 0, 0, L, A, "#07070C", 0, 0.58), linha(q, q, L - q * 2, 3), linha(q, A - q - 3, L - q * 2, 3), linha(q, q, 3, A - q * 2), linha(L - q - 3, q, 3, A - q * 2), ...p.layers]);
    },
  },
  {
    id: "cartaz",
    nome: "Cartaz",
    quando: "título grande que deve ser lido antes da foto",
    criar: (d) => {
      const f = "#FFFFFF";
      const p = pilha([{ tipo: "barra", cor: d.cor, w: 120, h: 16, depois: d.etiqueta ? 30 : 50 }, ...conteudo(d, { fonte: ANTON, peso: 400, max: 136, linha: 1.12, maiusculas: true }, { titulo: ESCURO, texto: "#4A4C54", detalhe: legivel(d.cor, f), botao: d.cor })], { x: M, y: M, w: L - M * 2, h: 680 });
      const y = Math.round(p.fim + 56);
      return doc(f, [...p.layers, foto(d, 0, y, L, A - y)]);
    },
  },
  {
    id: "circulo",
    nome: "Círculo",
    quando: "produto, prato ou pessoa em destaque",
    criar: (d) => {
      const f = misturar(d.cor, "#FFFFFF", 0.88);
      const p = pilha(conteudo(d, { fonte: POPPINS, peso: 700, max: 84, linha: 1.1 }, { titulo: ESCURO, texto: "#4A4C54", detalhe: legivel(d.cor, f), botao: d.cor }), { x: M, y: 790, w: L - M * 2, h: A - 790 - 64 }, { alinhar: "center", vertical: "meio" });
      return doc(f, [formaPadrao({ nome: "Aro", x: 196, y: 40, w: 688, h: 688, forma: "circulo", fill: d.cor }), foto(d, 220, 64, 640, 640, 320), ...p.layers]);
    },
  },
  {
    id: "lateral",
    nome: "Lateral",
    quando: "foto em pé, pessoa ou ambiente",
    criar: (d) => {
      const f = misturar(d.cor, "#0B0C10", 0.84);
      const p = pilha([{ tipo: "barra", cor: legivel(d.cor, f), w: 80, h: 8, depois: 32 }, ...conteudo(d, { fonte: POPPINS, peso: 700, max: 78, linha: 1.12 }, { titulo: "#FFFFFF", texto: "#C9CBD3", detalhe: legivel(d.cor, f), botao: d.cor })], { x: 64, y: 90, w: 476, h: A - 180 }, { vertical: "meio" });
      return doc(f, [foto(d, 596, 0, L - 596, A), ...p.layers]);
    },
  },
  {
    id: "lista",
    nome: "Lista de dicas",
    quando: "há destaques: dicas, passos ou benefícios",
    criar: (d) => {
      const f = "#F6F6F3";
      const itens = d.destaques.slice(0, 3);
      const passo = 158;
      const base = A - 70 - (d.cta ? 124 : 0) - itens.length * passo;
      const p = pilha(conteudo({ ...d, destaques: [], cta: "" }, { fonte: POPPINS, peso: 800, max: 76, linha: 1.1 }, { titulo: ESCURO, texto: "#55575F", detalhe: legivel(d.cor, f), botao: d.cor }), { x: M, y: 410, w: L - M * 2, h: base - 440 }, { vertical: "meio" });
      const layers: Layer[] = [foto(d, 0, 0, L, 370), ...p.layers];
      itens.forEach((t, i) => {
        const y = base + i * passo;
        layers.push(bloco("Item", M, y, L - M * 2, 134, "#FFFFFF", 24));
        layers.push(formaPadrao({ nome: "Número", x: M + 26, y: y + 26, w: 82, h: 82, forma: "circulo", fill: d.cor }));
        layers.push(textoPadrao({ nome: `${i + 1}`, texto: `${i + 1}`, x: M + 26, y: y + 50, w: 82, h: 50, tamanho: 42, peso: 700, fonte: POPPINS, cor: sobreBotao(d.cor), sombra: false }));
        layers.push(...pilha([{ tipo: "texto", texto: t, max: 38, peso: 600, fonte: POPPINS, cor: ESCURO, linha: 1.2, depois: 0 }], { x: M + 140, y: y + 12, w: L - M * 2 - 176, h: 110 }, { vertical: "meio" }).layers);
      });
      if (d.cta) layers.push(...pilha([{ tipo: "botao", texto: d.cta, cor: d.cor, corTexto: sobreBotao(d.cor), depois: 0 }], { x: M, y: A - 70 - 88, w: L - M * 2, h: 88 }, { alinhar: "center" }).layers);
      return doc(f, layers);
    },
  },
  {
    id: "evento",
    nome: "Evento",
    quando: "há evento com data, hora ou local",
    criar: (d) => {
      const [nome = "", ...dados] = d.evento;
      const t = sobre(d.cor);
      const faixa = 190;
      const p = pilha(conteudo({ ...d, titulo: nome || d.titulo, evento: [], destaques: d.destaques }, { fonte: ANTON, peso: 400, max: 150, linha: 1.12, maiusculas: true }, { titulo: "#FFFFFF", texto: "#E6E6EA", detalhe: "#FFFFFF", botao: "#FFFFFF" }), { x: M, y: 420, w: L - M * 2, h: A - faixa - 420 - 56 }, { vertical: "base" });
      const q = pilha(dados.slice(0, 2).map((x, i): Bloco => ({ tipo: "texto", texto: x, max: i ? 34 : 52, peso: i ? 500 : 700, fonte: POPPINS, cor: t, linha: 1.2, depois: 6 })), { x: M, y: A - faixa + 20, w: L - M * 2, h: faixa - 40 }, { vertical: "meio" });
      return doc("#07070C", [foto(d, 0, 0, L, A, 0, 0.32), sombra(Math.max(0, p.topo - 260), A), bloco("Faixa", 0, A - faixa, L, faixa, d.cor), ...p.layers, ...q.layers]);
    },
  },
];

const ESCUROS = new Set(["cinema", "moldura", "evento"]);

const COMPACTOS = new Set(["editorial", "bloco", "circulo", "lista"]);

/** Troca o modelo quando ele não serve para o conteúdo que veio. */
export function modeloSeguro(id: string, d: DadosArte): ModeloArte {
  const cinema = MODELOS[0]!;
  const m = MODELOS.find((x) => x.id === id) ?? cinema;
  if (m.id === "evento" && d.evento.length < 2) return cinema;
  if (m.id === "lista" && (d.destaques.length < 2 || d.evento.length)) return cinema;
  if (COMPACTOS.has(m.id) && d.destaques.length + d.evento.length > 3) return MODELOS.find((x) => x.id === "cartaz") ?? cinema;
  return m;
}

export function criarArte(id: string, d: DadosArte): Documento {
  const m = modeloSeguro(id, d);
  const arte: Documento = { ...m.criar(d), modelo: m.id };
  // Nos modelos de foto inteira, a marca assina no alto, sobre um leve escurecido.
  if (ESCUROS.has(m.id)) arte.layers.push(...assinatura(d, M, m.id === "moldura" ? 90 : 64, L - M * 2, "#FFFFFF", m.id === "moldura" ? "center" : "left"));
  return arte;
}
