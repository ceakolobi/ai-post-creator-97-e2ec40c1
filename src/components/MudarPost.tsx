import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LayoutTemplate, Loader2, Undo2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { mudarPostComIA } from "@/lib/ai-generator.functions";
import { montarArte } from "@/lib/arte-post";
import { useProfile, type Post } from "@/lib/data";
import type { MarcaConfig } from "@/lib/logo";
import { MODELOS, modeloSeguro } from "@/lib/modelos-arte";
import { GRUPOS, type ArteSalva } from "@/lib/nichos-arte";

const EXEMPLOS = ["Deixa o título mais curto", "Troca a foto", "Usa azul", "Muda o texto do botão"];
type Versao = Pick<Post, "arte" | "imagem_url" | "legenda" | "hashtags" | "titulo_curto">;

/** Próximo desenho que serve para este conteúdo: primeiro os do nicho, depois os outros. */
export function proximoModelo(arte: ArteSalva) {
  const ordem = [...new Set([...GRUPOS[arte.grupo].modelos, ...MODELOS.map((m) => m.id)])];
  const servem = ordem.filter((id) => modeloSeguro(id, { ...arte, marca: "" }).id === id);
  return servem[(servem.indexOf(arte.modelo) + 1) % servem.length] ?? arte.modelo;
}

export function MudarPost({ post, marca, onMudar }: { post: Post; marca: MarcaConfig | null; onMudar?: (p: Post) => void }) {
  const { user } = useAuth();
  const { data: perfil } = useProfile();
  const queryClient = useQueryClient();
  const fnMudar = useServerFn(mudarPostComIA);
  const [pedido, setPedido] = useState("");
  const [ocupado, setOcupado] = useState<"ia" | "modelo" | "voltar" | null>(null);
  const [resposta, setResposta] = useState("");
  const [antes, setAntes] = useState<Versao[]>([]);
  const arte = post.arte!;

  async function salvar(v: Versao, guardarAntes = true) {
    const { error } = await supabase
      .from("posts_gerados")
      .update({ ...v, arte: v.arte as unknown as Json })
      .eq("id", post.id);
    if (error) throw new Error("Não conseguimos salvar a mudança.");
    if (guardarAntes) {
      const { arte: a, imagem_url, legenda, hashtags, titulo_curto } = post;
      setAntes((l) => [...l.slice(-9), { arte: a ?? null, imagem_url, legenda, hashtags, titulo_curto }]);
    }
    onMudar?.({ ...post, ...v });
    await queryClient.invalidateQueries({ queryKey: ["posts"] });
  }

  async function executar(tipo: "ia" | "modelo" | "voltar", acao: () => Promise<void>) {
    if (ocupado || !user) return;
    setOcupado(tipo);
    try {
      await acao();
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Não conseguimos fazer a mudança. Tente novamente.");
    } finally {
      setOcupado(null);
    }
  }

  const desenhar = (a: ArteSalva) => montarArte(user!.id, a, { nome: perfil?.nome_negocio ?? "", logo: marca });

  const pedir = () =>
    executar("ia", async () => {
      setResposta("");
      const r = await fnMudar({ data: { post_id: post.id, pedido } });
      if (r.mudou) {
        const imagem_url = await desenhar(r.arte);
        await salvar({ arte: r.arte, imagem_url, legenda: r.legenda, hashtags: r.hashtags, titulo_curto: r.arte.titulo });
        setPedido("");
      }
      setResposta(r.resposta);
    });

  const trocarModelo = () =>
    executar("modelo", async () => {
      const nova = { ...arte, modelo: proximoModelo(arte) };
      const imagem_url = await desenhar(nova);
      const { legenda, hashtags, titulo_curto } = post;
      await salvar({ arte: nova, imagem_url, legenda, hashtags, titulo_curto });
      setResposta(`Modelo ${MODELOS.find((m) => m.id === nova.modelo)?.nome}.`);
    });

  const desfazer = () =>
    executar("voltar", async () => {
      await salvar(antes[antes.length - 1]!, false);
      setAntes((l) => l.slice(0, -1));
      setResposta("Voltei para a versão anterior.");
    });

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <Label htmlFor="pedido-mudanca" className="text-base font-semibold">
        O que você quer mudar?
      </Label>
      <Textarea
        id="pedido-mudanca"
        rows={2}
        maxLength={300}
        value={pedido}
        disabled={!!ocupado}
        onChange={(e) => setPedido(e.target.value)}
        placeholder="Escreva do seu jeito. Ex.: põe meu telefone no botão"
      />
      <div className="flex flex-wrap gap-2">
        {EXEMPLOS.map((x) => (
          <button
            key={x}
            type="button"
            disabled={!!ocupado}
            onClick={() => setPedido(x)}
            className="min-h-9 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-50"
          >
            {x}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="hero" onClick={pedir} disabled={!!ocupado || pedido.trim().length < 3}>
          {ocupado === "ia" ? <Loader2 className="animate-spin" /> : <Wand2 />}
          {ocupado === "ia" ? "Mudando..." : "Mudar"}
        </Button>
        <Button variant="outline" onClick={trocarModelo} disabled={!!ocupado}>
          {ocupado === "modelo" ? <Loader2 className="animate-spin" /> : <LayoutTemplate />}
          Trocar modelo
        </Button>
        {antes.length > 0 && (
          <Button variant="ghost" onClick={desfazer} disabled={!!ocupado}>
            {ocupado === "voltar" ? <Loader2 className="animate-spin" /> : <Undo2 />}
            Desfazer
          </Button>
        )}
      </div>
      <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">
        {resposta || "As mudanças com IA têm limite por post. Trocar o modelo não conta."}
      </p>
    </section>
  );
}
