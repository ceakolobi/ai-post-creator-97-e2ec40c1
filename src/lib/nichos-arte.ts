import { z } from "zod";

/** Modelos de arte por tipo de negócio. Sem nada de tela aqui: o servidor também usa. */
export const IDS_MODELO = ["cinema", "editorial", "bloco", "cartao", "moldura", "cartaz", "circulo", "lateral", "lista", "evento"] as const;
export type IdModelo = (typeof IDS_MODELO)[number];

export const GRUPOS = {
  beleza: { exemplos: "salão, estética, maquiagem", modelos: ["editorial", "circulo", "moldura"] },
  saude: { exemplos: "médico, dentista, fisioterapia, psicologia", modelos: ["editorial", "cartao", "lista"] },
  comida: { exemplos: "restaurante, cafeteria, delivery, confeitaria", modelos: ["circulo", "cartao", "cinema"] },
  fitness_barbearia: { exemplos: "academia, personal, barbearia, esporte", modelos: ["cinema", "lateral", "cartaz"] },
  varejo: { exemplos: "roupa, calçado, semijoia, loja", modelos: ["cartaz", "circulo", "bloco"] },
  servicos: { exemplos: "automação, tecnologia, contabilidade, advocacia, oficina", modelos: ["bloco", "cartao", "lista"] },
  imoveis_turismo: { exemplos: "imobiliária, pousada, viagem", modelos: ["cinema", "moldura", "lateral"] },
  pet_infantil: { exemplos: "pet shop, veterinária, escola, moda infantil", modelos: ["lista", "circulo", "bloco"] },
  comemorativo: { exemplos: "data comemorativa, ano novo, natal, agradecimento", modelos: ["cinema", "moldura", "cartao"] },
  outros: { exemplos: "o que não couber nos outros", modelos: ["cinema", "editorial", "bloco", "cartao", "moldura", "cartaz", "circulo", "lateral"] },
} as const satisfies Record<string, { exemplos: string; modelos: readonly IdModelo[] }>;
export type GrupoNicho = keyof typeof GRUPOS;
export const IDS_GRUPO = Object.keys(GRUPOS) as [GrupoNicho, ...GrupoNicho[]];

/** Modelos em que a foto ocupa a altura toda: pedem foto em pé. */
export const FOTO_EM_PE: ReadonlySet<string> = new Set(["cinema", "cartao", "moldura", "lateral", "evento"]);

/** Escolhe o modelo do grupo, sem repetir os últimos usados. Evento com dados manda no nicho. */
export function escolherModelo(p: { grupo: GrupoNicho; evento: number; destaques: number; recentes: string[]; sorteio?: number }): IdModelo {
  if (p.evento >= 2) return "evento";
  let opcoes: IdModelo[] = [...GRUPOS[p.grupo].modelos];
  // Com destaques escolhidos pelo cliente, ficam os modelos com espaço para eles.
  if (p.destaques || p.evento) {
    const cabem = opcoes.filter((m) => (m === "lista" ? p.destaques >= 2 && !p.evento : !["editorial", "bloco", "circulo"].includes(m)));
    opcoes = cabem.length ? cabem : ["cartaz", "cartao"];
  }
  for (const usado of p.recentes.slice(0, 2)) {
    if (opcoes.length > 1) opcoes = opcoes.filter((m) => m !== usado);
  }
  return opcoes[Math.floor((p.sorteio ?? Math.random()) * opcoes.length)] ?? "cinema";
}

const curto = (n: number) => z.string().transform((t) => t.replace(/\s+/g, " ").trim().slice(0, n)).catch("");
const foco = z.number().min(0).max(1).catch(0.5);
/** O que fica guardado no banco para a arte poder ser refeita. */
export const arteSchema = z.object({
  v: z.literal(1).catch(1),
  modelo: z.enum(IDS_MODELO).catch("cinema"),
  grupo: z.enum(IDS_GRUPO).catch("outros"),
  foto: z.string().max(200),
  etiqueta: curto(30),
  titulo: curto(70),
  subtitulo: curto(100),
  destaques: z.array(curto(44)).catch([]).transform((l) => l.filter(Boolean).slice(0, 3)),
  evento: z.array(curto(80)).catch([]).transform((l) => l.filter(Boolean).slice(0, 3)),
  cta: curto(60),
  cor: z.string().regex(/^#[0-9a-f]{6}$/i).catch("#7C3AED"),
  focoX: foco,
  focoY: foco,
});
export type ArteSalva = z.output<typeof arteSchema>;
