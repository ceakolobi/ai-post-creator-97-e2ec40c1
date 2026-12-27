import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const FORMATO_POST = {
  type: "object",
  additionalProperties: false,
  required: ["titulo_curto", "legenda", "hashtags", "prompt_imagem", "busca_foto", "arte"],
  properties: {
    titulo_curto: { type: "string" },
    legenda: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
    prompt_imagem: { type: "string" },
    busca_foto: { type: "array", items: { type: "string" } },
    arte: {
      type: "object",
      additionalProperties: false,
      required: ["subtitulo", "posicao_texto", "cor_destaque"],
      properties: {
        subtitulo: { type: "string" },
        posicao_texto: { type: "string", enum: ["topo", "base"] },
        cor_destaque: { type: "string" },
      },
    },
  },
};

const gerarPostInputSchema = z.object({
  nicho: z.string().max(120),
  palavras_chave: z.string().max(300),
  tom_de_voz: z.string().max(60),
  cores_marca: z.string().optional(),
  formato: z.string().max(40),
  user_id: z.string().optional(),
  titulo_personalizado: z.string().max(60).optional(),
  destaques: z.array(z.string().max(40)).max(3).optional(),
  cta: z.string().max(60).optional(),
  evento: z
    .object({
      tipo: z.string().max(40).optional(),
      nome: z.string().max(60).optional(),
      data: z.string().max(30).optional(),
      hora: z.string().max(20).optional(),
      local: z.string().max(80).optional(),
    })
    .optional(),
});

export const gerarPostComIA = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => gerarPostInputSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { exigirAcesso } = await import("@/lib/acesso.server");
    await exigirAcesso(context.supabase, context.userId, "posts");

    const {
      nicho,
      palavras_chave,
      tom_de_voz,
      formato,
      cores_marca,
      titulo_personalizado,
      destaques,
      cta,
      evento,
    } = data;

    const listaDestaques = (destaques ?? []).map((d) => d.trim()).filter(Boolean);
    const temEvento = !!(evento && (evento.nome || evento.data || evento.hora || evento.local));
    const linhaEvento = temEvento
      ? [
          evento?.tipo ? `Tipo: ${evento.tipo}` : "",
          evento?.nome ? `Nome: ${evento.nome}` : "",
          evento?.data ? `Data: ${evento.data}` : "",
          evento?.hora ? `Horário: ${evento.hora}` : "",
          evento?.local ? `Local: ${evento.local}` : "",
        ]
          .filter(Boolean)
          .join(" | ")
      : "";

    const systemPrompt = `Você é um especialista em marketing para Instagram focado em alto engajamento.
Gere um post profissional para o nicho "${nicho}" com as palavras-chave "${palavras_chave}".
O tom de voz deve ser "${tom_de_voz}" e o formato é "${formato}".${
      cores_marca ? `\nCores da marca: ${cores_marca}.` : ""
    }${
      titulo_personalizado
        ? `\nTÍTULO OBRIGATÓRIO (use exatamente este texto em "titulo_curto"): "${titulo_personalizado}"`
        : ""
    }${
      listaDestaques.length
        ? `\nDESTAQUES que vão aparecer na arte:\n- ${listaDestaques.join("\n- ")}`
        : ""
    }${cta ? `\nCHAMADA PARA AÇÃO: "${cta}"` : ""}${
      linhaEvento
        ? `\nEVENTO: ${linhaEvento}`
        : ""
    }

REGRAS:
1. "titulo_curto": gancho forte, no máximo 45 caracteres. Fale com o cliente final, em linguagem simples.
2. "legenda": engajadora, termina com uma chamada para ação${temEvento ? " e cita data, horário e local do evento" : ""}. Não inclua as hashtags nela.
3. Não invente preços, prazos, números, prêmios, depoimentos nem promessas de resultado.
4. Se o assunto for proteção veicular, nunca use "seguro", "seguradora" ou "apólice".
5. "hashtags": de 5 a 8, cada uma começando com #.
6. "prompt_imagem": em inglês, descreve UMA fotografia realista que combine com o nicho, com espaço livre e calmo na área do texto. A foto NÃO pode ter textos, letras, números, logotipos nem marcas: o texto entra depois, por cima.
7. "busca_foto": 3 buscas em inglês para um banco de fotos, da mais específica à mais geral, com 1 a 3 palavras cada, só coisas que se fotografam (exemplo: "barber shop", "haircut", "salon").
8. "arte": "subtitulo" com até 70 caracteres que completa o título; "posicao_texto" diz onde fica o espaço livre da foto; "cor_destaque" em hexadecimal (#RRGGBB)${cores_marca ? ", use a primeira cor da marca" : ", combinando com a foto"}.
9. Tudo em português do Brasil, com acentos corretos, menos "prompt_imagem" e "busca_foto".`;


    const { gerarTextoIA, gerarImagemIA } = await import("@/lib/ai-gateway.server");

    let conteudo: {
      titulo_curto?: string;
      legenda?: string;
      hashtags?: string[];
      prompt_imagem?: string;
      busca_foto?: string[];
      arte?: { subtitulo?: string; posicao_texto?: "topo" | "base"; cor_destaque?: string };
    } = {};

    try {
      conteudo = JSON.parse(await gerarTextoIA(systemPrompt, FORMATO_POST));
    } catch (error) {
      console.error("Erro ao gerar texto com IA:", error);
      throw new Error(
        error instanceof Error && error.message.includes("402")
          ? "O serviço de IA está sem saldo no momento. Avise o suporte."
          : "Não conseguimos gerar o texto do post agora. Tente novamente.",
      );
    }

    let imagem_url = "";
    let posicaoTexto: "topo" | "base" = conteudo.arte?.posicao_texto === "topo" ? "topo" : "base";
    try {
      const foto = await gerarImagemIA({
        prompt: `${
          conteudo.prompt_imagem || `Professional photo for ${nicho}, ${palavras_chave}`
        }. Realistic photograph, natural light, no text, no letters, no logo, no watermark`,
        termos: (conteudo.busca_foto ?? []).slice(0, 3),
        assunto: `${nicho}. ${conteudo.titulo_curto ?? ""}. ${conteudo.prompt_imagem ?? ""}`,
      });

      if (foto) {
        if (foto.posicao) posicaoTexto = foto.posicao;
        const bytes = Uint8Array.from(atob(foto.b64), (c) => c.charCodeAt(0));
        const path = `${context.userId}/${crypto.randomUUID()}.jpg`;
        const { error: upErr } = await context.supabase.storage
          .from("posts-instagram")
          .upload(path, bytes, { contentType: "image/jpeg", upsert: true });
        if (upErr) throw upErr;
        const { data: signed } = await context.supabase.storage
          .from("posts-instagram")
          .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
        imagem_url = signed?.signedUrl ?? "";
      }
    } catch (error) {
      // Texto já foi gerado: seguimos sem imagem em vez de falhar o post inteiro.
      console.error("Erro ao gerar/salvar imagem:", error);
    }

    const hashtags = Array.isArray(conteudo.hashtags) ? conteudo.hashtags : [];

    return {
      sucesso: true,
      nicho,
      titulo_curto: titulo_personalizado || conteudo.titulo_curto || `${nicho}: Dica do dia`,
      legenda: conteudo.legenda || "",
      hashtags,
      imagem_url,
      arte: {
        subtitulo: (conteudo.arte?.subtitulo ?? "").slice(0, 90),
        posicao: posicaoTexto,
        cor: /^#[0-9a-f]{6}$/i.test(conteudo.arte?.cor_destaque ?? "")
          ? conteudo.arte!.cor_destaque!
          : "#7C3AED",
      },
    };
  });
