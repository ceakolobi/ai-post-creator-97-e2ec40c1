import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Link2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { proximoHorarioPadrao } from "@/lib/agenda";
import type { Post } from "@/lib/data";
import { NOME_STATUS } from "@/lib/video";
import { conectarRedes, minhasRedes, publicacoesDoPost, publicarPost } from "@/lib/videos.functions";

const REDES = [
  { id: "instagram", nome: "Instagram" },
  { id: "facebook", nome: "Facebook" },
] as const;
type Rede = (typeof REDES)[number]["id"];
const msg = (e: unknown, padrao: string) => (e instanceof Error && e.message ? e.message : padrao);

/** Só aparece quando a publicação está ligada no servidor. */
export function PublicarPost({ post }: { post: Post }) {
  const { user } = useAuth();
  const fnRedes = useServerFn(minhasRedes);
  const fnLista = useServerFn(publicacoesDoPost);
  const [aberto, setAberto] = useState(false);
  const redes = useQuery({ queryKey: ["redes", user?.id], enabled: !!user, queryFn: () => fnRedes() });
  const ligado = redes.data?.ligado === true;
  const lista = useQuery({
    queryKey: ["publicacoes", post.id],
    enabled: ligado,
    queryFn: () => fnLista({ data: { post_id: post.id } }),
    refetchInterval: (q) => (q.state.data?.some((p) => p.status === "enviando") ? 10_000 : false),
  });
  if (!ligado) return null;
  const conectadas = REDES.map((r) => r.id).filter((r) => redes.data!.redes.includes(r));

  return (
    <>
      <Button variant="hero" onClick={() => setAberto(true)}>
        <Send /> Publicar
      </Button>
      {aberto && <Janela post={post} conectadas={conectadas} onFechar={() => setAberto(false)} />}
      {!!lista.data?.length && (
        <ul className="order-last w-full space-y-1 text-sm">
          {lista.data.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <Badge variant={p.status === "erro" ? "destructive" : "secondary"}>{NOME_STATUS[p.status]}</Badge>
              <span className="text-muted-foreground">
                {p.redes.map((r) => REDES.find((x) => x.id === r)?.nome ?? r).join(" e ")}
                {p.status === "agendado" && p.agendado_para
                  ? ` para ${new Date(p.agendado_para).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
                  : ""}
                {p.erro ? `: ${p.erro}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Janela({ post, conectadas, onFechar }: { post: Post; conectadas: Rede[]; onFechar: () => void }) {
  const queryClient = useQueryClient();
  const fnPublicar = useServerFn(publicarPost);
  const fnConectar = useServerFn(conectarRedes);
  const [redes, setRedes] = useState<Rede[]>(conectadas);
  const [legenda, setLegenda] = useState([post.legenda, post.hashtags].filter(Boolean).join("\n\n").slice(0, 2200));
  const [agendar, setAgendar] = useState(false);
  const [quando, setQuando] = useState(proximoHorarioPadrao());
  const [ocupado, setOcupado] = useState(false);

  async function conectar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      const { url } = await fnConectar({ data: { voltar: `/post/${post.id}` } });
      window.location.assign(url);
    } catch (e) {
      toast.error(msg(e, "Não conseguimos abrir a conexão."));
      setOcupado(false);
    }
  }

  async function enviar() {
    if (ocupado) return;
    if (agendar && !quando) {
      toast.error("Escolha a data e a hora.");
      return;
    }
    setOcupado(true);
    try {
      await fnPublicar({
        data: { post_id: post.id, redes, legenda, agendado_para: agendar ? new Date(quando).toISOString() : null },
      });
      toast.success(agendar ? "Publicação agendada." : "Enviado. A confirmação aparece aqui embaixo.");
      onFechar();
    } catch (e) {
      toast.error(msg(e, "Não conseguimos publicar."));
      setOcupado(false);
    } finally {
      queryClient.invalidateQueries({ queryKey: ["publicacoes", post.id] });
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !ocupado && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publicar post</DialogTitle>
          <DialogDescription>
            {conectadas.length ? "Escolha as redes e confira a legenda." : "Conecte o Instagram ou o Facebook uma vez só."}
          </DialogDescription>
        </DialogHeader>
        {conectadas.length > 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {REDES.map((r) => (
                <Label key={r.id} className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3">
                  <Checkbox
                    checked={redes.includes(r.id)}
                    disabled={!conectadas.includes(r.id)}
                    onCheckedChange={(c) => setRedes((a) => (c ? [...a, r.id] : a.filter((x) => x !== r.id)))}
                  />
                  {r.nome}
                </Label>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="legenda-post">Legenda</Label>
              <Textarea id="legenda-post" rows={6} maxLength={2200} value={legenda} onChange={(e) => setLegenda(e.target.value)} />
            </div>
            <Label className="flex min-h-11 items-center gap-2">
              <Checkbox checked={agendar} onCheckedChange={(c) => setAgendar(!!c)} /> Agendar para depois
            </Label>
            {agendar && (
              <Input type="datetime-local" aria-label="Data e hora" value={quando} onChange={(e) => setQuando(e.target.value)} />
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={conectar} disabled={ocupado}>
            <Link2 /> {conectadas.length ? "Conectar outra rede" : "Conectar rede"}
          </Button>
          {conectadas.length > 0 && (
            <Button variant="hero" onClick={enviar} disabled={ocupado || !redes.length || !legenda.trim()}>
              {ocupado ? <Loader2 className="animate-spin" /> : agendar ? <CalendarClock /> : <Send />}
              {agendar ? "Agendar" : "Publicar agora"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
