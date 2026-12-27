export type FormatoId =
  | "post-quadrado"
  | "post-retrato"
  | "story"
  | "facebook-feed"
  | "capa-facebook";

export type FormatoArte = {
  id: FormatoId;
  nome: string;
  rede: string;
  w: number;
  h: number;
};

export const FORMATOS: FormatoArte[] = [
  { id: "post-quadrado", nome: "Post quadrado 1:1", rede: "Instagram / Facebook", w: 1080, h: 1080 },
  { id: "post-retrato", nome: "Post retrato 4:5", rede: "Instagram", w: 1080, h: 1350 },
  { id: "story", nome: "Story / Reels 9:16", rede: "Instagram / Facebook", w: 1080, h: 1920 },
  { id: "facebook-feed", nome: "Feed Facebook 1.91:1", rede: "Facebook", w: 1200, h: 628 },
  { id: "capa-facebook", nome: "Capa Facebook", rede: "Facebook", w: 1640, h: 856 },
];

export const FONTES = [
  { id: "'Inter', system-ui, sans-serif", nome: "Inter (moderna)" },
  { id: "Georgia, 'Times New Roman', serif", nome: "Georgia (serifada)" },
  { id: "'Trebuchet MS', sans-serif", nome: "Trebuchet (amigável)" },
  { id: "Impact, 'Arial Black', sans-serif", nome: "Impact (impacto)" },
  { id: "'Courier New', monospace", nome: "Courier (técnica)" },
  { id: "'Brush Script MT', cursive", nome: "Script (manuscrita)" },
];

export type BaseLayer = {
  id: string;
  nome: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  visivel: boolean;
  travado: boolean;
};

export type TextLayer = BaseLayer & {
  type: "texto";
  texto: string;
  cor: string;
  fonte: string;
  tamanho: number;
  peso: number;
  alinhamento: "left" | "center" | "right";
  lineHeight: number;
  letterSpacing: number;
  maiusculas: boolean;
  sombra: boolean;
};

export type ImageLayer = BaseLayer & {
  type: "imagem";
  src: string;
  radius: number;
  /** Corta a foto para preencher a caixa, sem esticar. */
  cobrir?: boolean;
  /** Onde está o assunto na foto, de 0 a 1. */
  focoX?: number;
  focoY?: number;
  /** Em que altura da caixa o assunto deve ficar, de 0 a 1. */
  alvoY?: number;
};

export type ShapeLayer = BaseLayer & {
  type: "forma";
  fill: string;
  radius: number;
  forma: "retangulo" | "circulo";
  /** Começa transparente em cima e chega à cor cheia embaixo. */
  degrade?: boolean;
};

export type Layer = TextLayer | ImageLayer | ShapeLayer;

export type Documento = {
  formato: FormatoId;
  fundo: string;
  fundoFim: string;
  fundoGradiente: boolean;
  /** Modelo que gerou a arte, quando veio da IA. */
  modelo?: string;
  layers: Layer[];
};

export function novoId() {
  return Math.random().toString(36).slice(2, 10);
}

export function tamanhoFormato(id: FormatoId): FormatoArte {
  return FORMATOS.find((f) => f.id === id) ?? FORMATOS[0]!;
}

export function textoPadrao(over: Partial<TextLayer> = {}): TextLayer {
  return {
    id: novoId(),
    nome: "Texto",
    type: "texto",
    x: 90,
    y: 380,
    w: 900,
    h: 240,
    rotation: 0,
    opacity: 1,
    visivel: true,
    travado: false,
    texto: "Escreva aqui",
    cor: "#FFFFFF",
    fonte: FONTES[0]!.id,
    tamanho: 84,
    peso: 700,
    alinhamento: "center",
    lineHeight: 1.15,
    letterSpacing: 0,
    maiusculas: false,
    sombra: true,
    ...over,
  };
}

export function formaPadrao(over: Partial<ShapeLayer> = {}): ShapeLayer {
  return {
    id: novoId(),
    nome: "Forma",
    type: "forma",
    x: 120,
    y: 120,
    w: 480,
    h: 300,
    rotation: 0,
    opacity: 1,
    visivel: true,
    travado: false,
    fill: "#7C3AED",
    radius: 32,
    forma: "retangulo",
    ...over,
  };
}

export function imagemPadrao(src: string, over: Partial<ImageLayer> = {}): ImageLayer {
  return {
    id: novoId(),
    nome: "Imagem",
    type: "imagem",
    x: 0,
    y: 0,
    w: 1080,
    h: 1080,
    rotation: 0,
    opacity: 1,
    visivel: true,
    travado: false,
    src,
    radius: 0,
    ...over,
  };
}

export type Template = {
  id: string;
  nome: string;
  descricao: string;
  criar: () => Documento;
};

export const TEMPLATES: Template[] = [
  {
    id: "titulo-impacto",
    nome: "Título de impacto",
    descricao: "Fundo gradiente + frase forte centralizada.",
    criar: () => ({
      formato: "post-quadrado",
      fundo: "#0B0B12",
      fundoFim: "#7C3AED",
      fundoGradiente: true,
      layers: [
        textoPadrao({
          nome: "Título",
          texto: "SUA MENSAGEM\nEM DESTAQUE",
          tamanho: 108,
          y: 380,
          maiusculas: true,
        }),
        textoPadrao({
          nome: "Assinatura",
          texto: "@seuperfil",
          tamanho: 40,
          peso: 500,
          y: 920,
          h: 70,
          sombra: false,
        }),
      ],
    }),
  },
  {
    id: "promocao",
    nome: "Promoção",
    descricao: "Selo colorido, oferta e chamada para ação.",
    criar: () => ({
      formato: "post-quadrado",
      fundo: "#111122",
      fundoFim: "#D946EF",
      fundoGradiente: true,
      layers: [
        formaPadrao({ nome: "Selo", x: 90, y: 140, w: 380, h: 110, radius: 60, fill: "#D946EF" }),
        textoPadrao({ nome: "Etiqueta", texto: "OFERTA", tamanho: 52, x: 90, y: 165, w: 380, h: 70 }),
        textoPadrao({ nome: "Preço", texto: "50% OFF", tamanho: 140, y: 420, h: 200 }),
        textoPadrao({
          nome: "CTA",
          texto: "Chame no direct e garanta o seu",
          tamanho: 44,
          peso: 500,
          y: 880,
          h: 80,
        }),
      ],
    }),
  },
  {
    id: "evento",
    nome: "Evento",
    descricao: "Nome, data, hora e local organizados.",
    criar: () => ({
      formato: "post-retrato",
      fundo: "#0B0B12",
      fundoFim: "#1E1B4B",
      fundoGradiente: true,
      layers: [
        textoPadrao({ nome: "Tipo", texto: "PALESTRA", tamanho: 44, y: 220, h: 70, peso: 500 }),
        textoPadrao({ nome: "Nome", texto: "Noite da\nCriatividade", tamanho: 110, y: 340, h: 300 }),
        textoPadrao({ nome: "Data", texto: "12 DE MAIO • 19H", tamanho: 52, y: 780, h: 80 }),
        textoPadrao({
          nome: "Local",
          texto: "Espaço Aurora — Rua das Flores, 120",
          tamanho: 38,
          peso: 500,
          y: 900,
          h: 80,
        }),
      ],
    }),
  },
  {
    id: "story-limpo",
    nome: "Story limpo",
    descricao: "Formato 9:16 com texto no terço superior.",
    criar: () => ({
      formato: "story",
      fundo: "#0B0B12",
      fundoFim: "#312E81",
      fundoGradiente: true,
      layers: [
        textoPadrao({ nome: "Título", texto: "Novidade\nchegando", tamanho: 120, y: 420, h: 320 }),
        textoPadrao({
          nome: "Sub",
          texto: "Arrasta pra cima",
          tamanho: 48,
          peso: 500,
          y: 1520,
          h: 90,
        }),
      ],
    }),
  },
];

export function documentoInicial(): Documento {
  return TEMPLATES[0]!.criar();
}
