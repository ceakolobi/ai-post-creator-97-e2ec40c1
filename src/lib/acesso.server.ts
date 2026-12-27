import { VISITANTE } from "@/lib/plans";
import { calcularUso, inicioDoMes, type Post, type Subscription } from "@/lib/data";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Confere plano e prazo no servidor. A checagem da tela sozinha pode ser burlada. */
export async function exigirAcesso(supabase: any, userId: string, recurso: "posts" | "conta" | "cadastro") {
  const [papel, assinatura, posts] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle(),
    supabase.from("subscriptions").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("posts_gerados").select("created_at").eq("user_id", userId).gte("created_at", inicioDoMes()),
  ]);
  if (papel.error || assinatura.error || posts.error) {
    console.error("Erro ao conferir o plano:", papel.error ?? assinatura.error ?? posts.error);
    throw new Error("Não conseguimos conferir o seu plano agora. Tente novamente.");
  }
  if (papel.data) return;

  if (["cancelado", "inativo", "expirado", "reembolsado"].includes(assinatura.data?.status ?? "")) {
    throw new Error("Sua assinatura está inativa. Escolha um plano para continuar.");
  }
  const visitante = assinatura.data?.plano_ativo === VISITANTE;
  if (visitante && recurso === "cadastro") throw new Error("Crie sua conta grátis para usar esta função.");
  const uso = calcularUso(posts.data as Post[], assinatura.data as Subscription | null, false);
  if (visitante && (uso.trialExpirado || (recurso === "posts" && uso.bloqueado))) {
    throw new Error("Seu teste acabou. Crie sua conta grátis para continuar.");
  }
  if (uso.trialExpirado) throw new Error("Seu teste grátis terminou. Escolha um plano para continuar.");
  if (uso.limite === 0) throw new Error("Sua conta está sem plano ativo. Escolha um plano para continuar.");
  if (recurso === "posts" && uso.bloqueado) throw new Error("Você atingiu o limite de posts deste mês.");
}

const AVISOS: Record<string, string> = {
  COTA_POSTS: "Você atingiu o limite de criações deste mês.",
  COTA_EDICOES: "Este post chegou ao limite de mudanças. Crie um novo para continuar.",
  TESTE_CHEIO: "Os testes de hoje acabaram. Crie sua conta grátis ou volte amanhã.",
  SEM_PLANO: "Sua conta está sem plano ativo. Escolha um plano para continuar.",
  POST_INVALIDO: "Não encontramos este post.",
};

/** Conta cada uso da IA no banco antes de gastar. O usuário não consegue apagar essa conta. */
export async function registrarUso(supabase: any, tipo: "post" | "edicao", postId?: string) {
  const { error } = await supabase.rpc("registrar_uso", { p_tipo: tipo, p_post_id: postId ?? null });
  if (!error) return;
  const aviso = Object.keys(AVISOS).find((k) => String(error.message).includes(k));
  if (!aviso) console.error("Erro ao registrar uso:", error);
  throw new Error(aviso ? AVISOS[aviso] : "Não conseguimos conferir o seu limite agora. Tente novamente.");
}
