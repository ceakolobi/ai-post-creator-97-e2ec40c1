import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Clapperboard, Download, Link2, Loader2, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/EmptyState";
import { formatarQuando, proximoHorarioPadrao } from "@/lib/agenda";
import { useAuth } from "@/hooks/useAuth";
import { conectarRedes, criarRoteiro, criarVideo, listarVideos, minhasRedes, publicarVideo } from "@/lib/videos.functions";
import { NOME_STATUS, REDES_VIDEO, VOZES, type RedeVideo } from "@/lib/video";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Vídeos — Hagoth" },
      { name: "description", content: "Crie Reels narrados e publique nas suas redes." },
    ],
  }),
  component: Videos,
});

type Item = Awaited<ReturnType<typeof listarVideos>>["videos"][number];
const TONS = ["Profissional", "Descontraído", "Inspirador", "Direto ao ponto", "Divertido"];
const msg = (e: unknown, padrao: string) => (e instanceof Error && e.message ? e.message : padrao);
const nomeRede = (id: string) => REDES_VIDEO.find((r) => r.id === id)?.nome ?? id;

function Videos() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fnRoteiro = useServerFn(criarRoteiro);
  const fnVideo = useServerFn(criarVideo);
  const fnLista = useServerFn(listarVideos);
  const fnRedes = useServerFn(minhasRedes);
  const fnConectar = useServerFn(conectarRedes);

  const [tema, setTema] = useState("");
  const [tom, setTom] = useState(TONS[0]!);
  const [voz, setVoz] = useState<string>(VOZES[0].id);
  const [rascunho, setRascunho] = useState<{ roteiro: string; legenda: string; termos: string[] } | null>(null);
  const [ocupado, setOcupado] = useState<"roteiro" | "video" | "conectar" | null>(null);
  const [publicar, setPublicar] = useState<Item | null>(null);

  const lista = useQuery({
    queryKey: ["videos", user?.id],
    enabled: !!user,
    queryFn: () => fnLista(),
    refetchInterval: (q) => {
      const vs = q.state.data?.videos ?? [];
      if (vs.some((v) => v.status === "gerando")) return 6000;
      return vs.some((v) => v.publicacoes.some((p) => p.status === "enviando")) ? 12000 : false;
    },
  });
  const redes = useQuery({ queryKey: ["redes", user?.id], enabled: !!user, queryFn: () => fnRedes() });

  async function gerarRoteiro(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado("roteiro");
    try {
      setRascunho(await fnRoteiro({ data: { tema, tom } }));
    } catch (err) {
      toast.error(msg(err, "Não conseguimos escrever o roteiro."));
    } finally {
      setOcupado(null);
    }
  }

  async function gerarVideo() {
    if (!rascunho || ocupado) return;
    setOcupado("video");
    try {
      await fnVideo({ data: { tema, voz: voz as (typeof VOZES)[number]["id"], ...rascunho } });
      setRascunho(null);
      setTema("");
      toast.success("Vídeo em produção. Você pode sair desta tela.");
    } catch (err) {
      toast.error(msg(err, "Não conseguimos iniciar o vídeo."));
    } finally {
      setOcupado(null);
      queryClient.invalidateQueries({ queryKey: ["videos"] });
    }
  }

  async function conectar() {
    if (ocupado) return;
    setOcupado("conectar");
    try {
      const { url } = await fnConectar({ data: { voltar: "/videos" } });
      window.location.assign(url);
    } catch (err) {
      toast.error(msg(err, "Não conseguimos abrir a conexão."));
      setOcupado(null);
    }
  }

  const videos = lista.data?.videos ?? [];
  const conectadas = redes.data?.redes ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Vídeos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Do tema ao Reel narrado, pronto para publicar.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {conectadas.map((r) => (
            <Badge key={r} variant="secondary">
              {nomeRede(r)}
            </Badge>
          ))}
          <Button variant="outline" onClick={conectar} disabled={!redes.data?.ligado || ocupado !== null}>
            {ocupado === "conectar" ? <Loader2 className="animate-spin" /> : <Link2 />}
            {conectadas.length ? "Gerenciar redes" : "Conectar redes"}
          </Button>
        </div>
      </div>
      {redes.isError && <p className="text-sm text-destructive">Não conseguimos consultar as suas redes agora.</p>}

      <section className="rounded-2xl border border-border bg-card p-5">
        <form onSubmit={gerarRoteiro} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="tema">Sobre o que é o vídeo?</Label>
            <Input
              id="tema"
              value={tema}
              onChange={(e) => setTema(e.target.value)}
              minLength={3}
              maxLength={200}
              required
              placeholder="Ex.: 3 sinais de que sua empresa precisa de atendimento automático"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tom">Tom</Label>
              <Select value={tom} onValueChange={setTom}>
                <SelectTrigger id="tom">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TONS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="voz">Voz</Label>
              <Select value={voz} onValueChange={setVoz}>
                <SelectTrigger id="voz">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VOZES.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" variant={rascunho ? "outline" : "hero"} disabled={ocupado !== null}>
            {ocupado === "roteiro" ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {rascunho ? "Escrever outro roteiro" : "Escrever roteiro"}
          </Button>
        </form>

        {rascunho && (
          <div className="mt-6 space-y-4 border-t border-border pt-6">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="roteiro">Roteiro (é o que será narrado)</Label>
                <Textarea
                  id="roteiro"
                  rows={8}
                  maxLength={1500}
                  value={rascunho.roteiro}
                  onChange={(e) => setRascunho({ ...rascunho, roteiro: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="legenda">Legenda do post</Label>
                <Textarea
                  id="legenda"
                  rows={8}
                  maxLength={2200}
                  value={rascunho.legenda}
                  onChange={(e) => setRascunho({ ...rascunho, legenda: e.target.value })}
                />
              </div>
            </div>
            <Button variant="hero" onClick={gerarVideo} disabled={ocupado !== null || rascunho.roteiro.trim().length < 20}>
              {ocupado === "video" ? <Loader2 className="animate-spin" /> : <Clapperboard />}
              Criar vídeo
            </Button>
          </div>
        )}
      </section>

      {lista.isLoading && <p className="text-sm text-muted-foreground">Carregando...</p>}
      {lista.isError && <p className="text-sm text-destructive">Não conseguimos carregar os seus vídeos.</p>}
      {lista.isSuccess && videos.length === 0 && (
        <EmptyState titulo="Nenhum vídeo ainda" descricao="Escreva o tema acima e crie o seu primeiro Reel." />
      )}
      {videos.length > 0 && (
        <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((v) => (
            <CartaoVideo key={v.id} video={v} onPublicar={() => setPublicar(v)} />
          ))}
        </section>
      )}

      {publicar && (
        <DialogoPublicar
          key={publicar.id}
          video={publicar}
          conectadas={conectadas}
          onFechar={() => setPublicar(null)}
        />
      )}
      <p className="text-xs text-muted-foreground">
        Vídeos gerados com MoneyPrinterTurbo (© 2024 Harry, licença MIT). Cenas: Pixabay.
      </p>
    </div>
  );
}

function CartaoVideo({ video, onPublicar }: { video: Item; onPublicar: () => void }) {
  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex aspect-[9/16] items-center justify-center overflow-hidden rounded-xl bg-secondary">
        {video.status === "pronto" && video.url ? (
          <video src={video.url} controls preload="metadata" playsInline className="size-full object-cover" />
        ) : video.status === "gerando" ? (
          <div className="w-2/3 space-y-3 text-center text-sm text-muted-foreground">
            <Loader2 className="mx-auto size-6 animate-spin" />
            <p>Produzindo o vídeo...</p>
            <Progress value={video.progresso} aria-label="Progresso do vídeo" />
          </div>
        ) : (
          <p className="px-6 text-center text-sm text-muted-foreground">{video.erro ?? "Vídeo indisponível."}</p>
        )}
      </div>
      <div>
        <p className="font-medium">{video.tema}</p>
        <p className="text-xs text-muted-foreground">{formatarQuando(video.created_at)}</p>
      </div>
      {video.publicacoes.map((p) => (
        <div key={p.id} className="rounded-xl bg-secondary p-3 text-xs">
          <p>
            <strong>{NOME_STATUS[p.status]}</strong>: {p.redes.map(nomeRede).join(", ")}
            {p.agendado_para && ` em ${formatarQuando(p.agendado_para)}`}
          </p>
          {p.erro && <p className="mt-1 text-destructive">{p.erro}</p>}
        </div>
      ))}
      {video.status === "pronto" && (
        <div className="mt-auto flex flex-wrap gap-2">
          <Button variant="hero" size="sm" onClick={onPublicar}>
            <Send /> Publicar
          </Button>
          {video.url && (
            <Button asChild variant="outline" size="sm">
              <a href={`${video.url}&download=hagoth-${video.id.slice(0, 8)}.mp4`}>
                <Download /> Baixar
              </a>
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

function DialogoPublicar({ video, conectadas, onFechar }: { video: Item; conectadas: RedeVideo[]; onFechar: () => void }) {
  const queryClient = useQueryClient();
  const fnPublicar = useServerFn(publicarVideo);
  const [redes, setRedes] = useState<RedeVideo[]>(conectadas);
  const [legenda, setLegenda] = useState(video.legenda);
  const [agendar, setAgendar] = useState(false);
  const [quando, setQuando] = useState(proximoHorarioPadrao());
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    if (enviando) return;
    if (agendar && !quando) {
      toast.error("Escolha a data e a hora.");
      return;
    }
    setEnviando(true);
    try {
      await fnPublicar({
        data: { video_id: video.id, redes, legenda, agendado_para: agendar ? new Date(quando).toISOString() : null },
      });
      toast.success(agendar ? "Publicação agendada." : "Enviado. Acompanhe a confirmação no cartão do vídeo.");
      onFechar();
    } catch (err) {
      toast.error(msg(err, "Não conseguimos publicar."));
      setEnviando(false);
    } finally {
      queryClient.invalidateQueries({ queryKey: ["videos"] });
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !enviando && onFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publicar vídeo</DialogTitle>
          <DialogDescription>
            {conectadas.length ? "Escolha as redes e confira a legenda." : "Conecte uma rede social antes de publicar."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {REDES_VIDEO.map((r) => (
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
            <Label htmlFor="legenda-pub">Legenda</Label>
            <Textarea id="legenda-pub" rows={5} maxLength={2200} value={legenda} onChange={(e) => setLegenda(e.target.value)} />
          </div>
          <Label className="flex min-h-11 items-center gap-2">
            <Checkbox checked={agendar} onCheckedChange={(c) => setAgendar(!!c)} /> Agendar para depois
          </Label>
          {agendar && (
            <Input type="datetime-local" aria-label="Data e hora" value={quando} onChange={(e) => setQuando(e.target.value)} />
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={enviando}>
            Cancelar
          </Button>
          <Button variant="hero" onClick={enviar} disabled={enviando || redes.length === 0}>
            {enviando ? <Loader2 className="animate-spin" /> : agendar ? <CalendarClock /> : <Send />}
            {agendar ? "Agendar" : "Publicar agora"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
