import { calcularUso, inicioDoMes, type Post, type Subscription } from "@/lib/data";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Confere plano e prazo no servidor. A checagem da tela sozinha pode ser burlada. */
export async function exigirAcesso(supabase: any, userId: string, recurso: "posts" | "conta") {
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
  const uso = calcularUso(posts.data as Post[], assinatura.data as Subscription | null, false);
  if (uso.trialExpirado) throw new Error("Seu teste grátis terminou. Escolha um plano para continuar.");
  if (uso.limite === 0) throw new Error("Sua conta está sem plano ativo. Escolha um plano para continuar.");
  if (recurso === "posts" && uso.bloqueado) throw new Error("Você atingiu o limite de posts deste mês.");
}
