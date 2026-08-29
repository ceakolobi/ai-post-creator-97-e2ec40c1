import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  LockOpen,
  Palette,
  Plus,
  Redo2,
  Save,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { usePosts } from "@/lib/data";
import { gerarPostComIA } from "@/lib/ai-generator.functions.ts";
import {
  carregarRascunho,
  listarBiblioteca,
  removerDaBiblioteca,
  salvarNaBiblioteca,
  salvarRascunho,
  type ArteSalva,
} from "@/lib/editor-storage";
import {
  documentoInicial,
  FONTES,
  FORMATOS,
  formaPadrao,
  imagemPadrao,
  novoId,
  tamanhoFormato,
  TEMPLATES,
  textoPadrao,
  type Documento,
  type FormatoId,
  type ImageLayer,
  type Layer,
  type ShapeLayer,
  type TextLayer,
} from "./editor-types";
import { baixarArte, gerarDataUrl } from "./render";

const LIMITE_HISTORICO = 60;

export function PostEditor() {
  const { user } = useAuth();
  const { data: posts } = usePosts();
  const gerarIA = useServerFn(gerarPostComIA);

  const [historico, setHistorico] = useState<Documento[]>([documentoInicial()]);
  const [indice, setIndice] = useState(0);
  const doc = historico[indice]!;

  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [nomeArte, setNomeArte] = useState("Minha arte");
  const [biblioteca, setBiblioteca] = useState<ArteSalva[]>([]);
  const [salvandoAuto, setSalvandoAuto] = useState<"ok" | "salvando">("ok");
  const [iaAberta, setIaAberta] = useState(false);
  const [iaNicho, setIaNicho] = useState("");
  const [iaPalavras, setIaPalavras] = useState("");
  const [iaCarregando, setIaCarregando] = useState(false);
  const [exportando, setExportando] = useState(false);

  const palcoRef = useRef<HTMLDivElement>(null);
  const [larguraPalco, setLarguraPalco] = useState(520);
  const inputImagemRef = useRef<HTMLInputElement>(null);

  const formato = tamanhoFormato(doc.formato);
  const escala = larguraPalco / formato.w;

  useEffect(() => {
    const rascunho = carregarRascunho();
    if (rascunho) setHistorico([rascunho]);
    setBiblioteca(listarBiblioteca());
  }, []);

  useEffect(() => {
    const el = palcoRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLarguraPalco(el.clientWidth));
    ro.observe(el);
    setLarguraPalco(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // salvar automaticamente
  useEffect(() => {
    setSalvandoAuto("salvando");
    const t = setTimeout(() => {
      salvarRascunho(doc);
      setSalvandoAuto("ok");
    }, 700);
    return () => clearTimeout(t);
  }, [doc]);

  const aplicar = useCallback(
    (proximo: Documento) => {
      setHistorico((h) => {
        const base = h.slice(Math.max(0, indice + 1 - LIMITE_HISTORICO), indice + 1);
        return [...base, proximo];
      });
      setIndice((i) => Math.min(i + 1, LIMITE_HISTORICO - 1));
    },
    [indice],
  );

  const atualizarLayer = useCallback(
    (id: string, patch: Partial<Layer>) => {
      aplicar({
        ...doc,
        layers: doc.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
      });
    },
    [aplicar, doc],
  );

  const camada = doc.layers.find((l) => l.id === selecionado) ?? null;

  function adicionar(l: Layer) {
    aplicar({ ...doc, layers: [...doc.layers, l] });
    setSelecionado(l.id);
  }

  function remover(id: string) {
    aplicar({ ...doc, layers: doc.layers.filter((l) => l.id !== id) });
    setSelecionado(null);
  }

  function duplicarCamada(id: string) {
    const alvo = doc.layers.find((l) => l.id === id);
    if (!alvo) return;
    const copia = { ...alvo, id: novoId(), nome: `${alvo.nome} (cópia)`, x: alvo.x + 32, y: alvo.y + 32 };
    aplicar({ ...doc, layers: [...doc.layers, copia as Layer] });
    setSelecionado(copia.id);
  }

  function mover(id: string, direcao: -1 | 1) {
    const i = doc.layers.findIndex((l) => l.id === id);
    const j = i + direcao;
    if (i < 0 || j < 0 || j >= doc.layers.length) return;
    const layers = [...doc.layers];
    const a = layers[i]!;
    layers[i] = layers[j]!;
    layers[j] = a;
    aplicar({ ...doc, layers });
  }

  function trocarFormato(id: FormatoId) {
    aplicar({ ...doc, formato: id });
  }

  function usarTemplate(templateId: string) {
    const t = TEMPLATES.find((x) => x.id === templateId);
    if (!t) return;
    aplicar(t.criar());
    setSelecionado(null);
    toast.success(`Template "${t.nome}" aplicado.`);
  }

  function duplicarPost() {
    aplicar({ ...doc, layers: doc.layers.map((l) => ({ ...l, id: novoId() })) });
    setNomeArte((n) => `${n} (cópia)`);
    toast.success("Post duplicado — salve como nova arte.");
  }

  async function onUploadImagem(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const proporcao = img.height / img.width;
        const largura = Math.min(formato.w, 720);
        adicionar(imagemPadrao(src, { w: largura, h: Math.round(largura * proporcao), x: 40, y: 40 }));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  }

  async function exportar() {
    setExportando(true);
    try {
      await baixarArte(doc, nomeArte);
      toast.success("Arte exportada em PNG.");
    } catch (e: any) {
      toast.error(e?.message ?? "Não foi possível exportar a arte.");
    } finally {
      setExportando(false);
    }
  }

  async function salvarArte() {
    try {
      const thumb = await gerarDataUrl(doc, 240 / formato.w);
      const itens = salvarNaBiblioteca({
        id: novoId(),
        nome: nomeArte || "Arte sem nome",
        atualizadoEm: new Date().toISOString(),
        thumb,
        doc,
      });
      setBiblioteca(itens);
      toast.success("Arte salva na biblioteca.");
    } catch {
      toast.error("Não conseguimos salvar a arte agora.");
    }
  }

  async function gerarComIA() {
    if (!user) return;
    if (!iaNicho.trim() || !iaPalavras.trim()) {
      toast.error("Preencha nicho e palavras-chave.");
      return;
    }
    setIaCarregando(true);
    try {
      const r: any = await gerarIA({
        data: {
          nicho: iaNicho.trim(),
          palavras_chave: iaPalavras.trim(),
          tom_de_voz: "Profissional",
          formato: "post único",
          user_id: user.id,
        },
      });
      const layers: Layer[] = [...doc.layers];
      if (r?.imagem_url) {
        layers.unshift(imagemPadrao(r.imagem_url, { nome: "Imagem IA", w: formato.w, h: formato.h }));
      }
      if (r?.titulo_curto) {
        layers.push(
          textoPadrao({
            nome: "Título IA",
            texto: r.titulo_curto,
            y: Math.round(formato.h * 0.35),
            w: formato.w - 160,
            x: 80,
          }),
        );
      }
      aplicar({ ...doc, layers });
      setIaAberta(false);
      toast.success("Conteúdo da IA adicionado à arte.");
    } catch (e: any) {
      toast.error(e?.message ?? "A IA não respondeu agora. Tente novamente.");
    } finally {
      setIaCarregando(false);
    }
  }

  function arrastar(e: React.PointerEvent, l: Layer, modo: "mover" | "redimensionar") {
    if (l.travado) return;
    e.stopPropagation();
    setSelecionado(l.id);
    const inicioX = e.clientX;
    const inicioY = e.clientY;
    const base = { x: l.x, y: l.y, w: l.w, h: l.h };
    const alvo = e.currentTarget as HTMLElement;
    alvo.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - inicioX) / escala;
      const dy = (ev.clientY - inicioY) / escala;
      if (modo === "mover") {
        atualizarLayer(l.id, { x: Math.round(base.x + dx), y: Math.round(base.y + dy) });
      } else {
        atualizarLayer(l.id, {
          w: Math.max(40, Math.round(base.w + dx)),
          h: Math.max(40, Math.round(base.h + dy)),
        });
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const fundoCss = useMemo(
    () =>
      doc.fundoGradiente
        ? `linear-gradient(135deg, ${doc.fundo}, ${doc.fundoFim})`
        : doc.fundo,
    [doc.fundo, doc.fundoFim, doc.fundoGradiente],
  );

  const postsComImagem = (posts ?? []).filter((p) => p.imagem_url).slice(0, 12);

  return (
    <div className="space-y-4">
      {/* Barra de ferramentas */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3">
        <Input
          value={nomeArte}
          onChange={(e) => setNomeArte(e.target.value)}
          className="h-9 w-44"
          aria-label="Nome da arte"
        />
        <Select value={doc.formato} onValueChange={(v) => trocarFormato(v as FormatoId)}>
          <SelectTrigger className="h-9 w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FORMATOS.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.nome} · {f.w}×{f.h}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="mx-1 h-6 w-px bg-border" />

        <Button
          size="sm"
          variant="outline"
          onClick={() => setIndice((i) => Math.max(0, i - 1))}
          disabled={indice === 0}
        >
          <Undo2 className="size-4" /> Desfazer
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setIndice((i) => Math.min(historico.length - 1, i + 1))}
          disabled={indice >= historico.length - 1}
        >
          <Redo2 className="size-4" /> Refazer
        </Button>

        <div className="mx-1 h-6 w-px bg-border" />

        <Button size="sm" variant="outline" onClick={duplicarPost}>
          <Copy className="size-4" /> Duplicar post
        </Button>
        <Button size="sm" variant="outline" onClick={salvarArte}>
          <Save className="size-4" /> Salvar na biblioteca
        </Button>
        <Button size="sm" variant="hero" onClick={exportar} disabled={exportando}>
          {exportando ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          Baixar PNG
        </Button>

        <span className="ml-auto text-xs text-muted-foreground">
          {salvandoAuto === "salvando" ? "Salvando…" : "Salvo automaticamente"}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* Coluna esquerda: elementos, camadas, templates */}
        <div className="space-y-4">
          <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
            <p className="text-sm font-medium">Adicionar elementos</p>
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="outline" onClick={() => adicionar(textoPadrao())}>
                <Type className="size-4" /> Texto
              </Button>
              <Button size="sm" variant="outline" onClick={() => adicionar(formaPadrao())}>
                <Shapes className="size-4" /> Forma
              </Button>
              <Button size="sm" variant="outline" onClick={() => inputImagemRef.current?.click()}>
                <ImageIcon className="size-4" /> Imagem
              </Button>
              <Button size="sm" variant="outline" onClick={() => setIaAberta(true)}>
                <Sparkles className="size-4" /> IA
              </Button>
            </div>
            <input
              ref={inputImagemRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onUploadImagem(f);
                e.target.value = "";
              }}
            />
          </div>

          <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Layers className="size-4" /> Camadas
            </p>
            <div className="space-y-1">
              {[...doc.layers].reverse().map((l) => (
                <div
                  key={l.id}
                  className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs ${
                    selecionado === l.id ? "border-primary bg-secondary/60" : "border-transparent"
                  }`}
                >
                  <button className="flex-1 truncate text-left" onClick={() => setSelecionado(l.id)}>
                    {l.nome}
                  </button>
                  <button
                    aria-label="Visibilidade"
                    onClick={() => atualizarLayer(l.id, { visivel: !l.visivel })}
                  >
                    {l.visivel ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </button>
                  <button aria-label="Travar" onClick={() => atualizarLayer(l.id, { travado: !l.travado })}>
                    {l.travado ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                  </button>
                  <button aria-label="Subir" onClick={() => mover(l.id, 1)}>
                    <ArrowUp className="size-3.5" />
                  </button>
                  <button aria-label="Descer" onClick={() => mover(l.id, -1)}>
                    <ArrowDown className="size-3.5" />
                  </button>
                  <button aria-label="Excluir" onClick={() => remover(l.id)}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              {doc.layers.length === 0 && (
                <p className="text-xs text-muted-foreground">Nenhuma camada ainda.</p>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
            <p className="text-sm font-medium">Templates</p>
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => usarTemplate(t.id)}
                className="w-full rounded-xl border border-border p-2 text-left text-xs hover:border-primary"
              >
                <span className="block font-medium">{t.nome}</span>
                <span className="block text-muted-foreground">{t.descricao}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Palco */}
        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div ref={palcoRef} className="mx-auto w-full">
              <div
                className="relative mx-auto overflow-hidden rounded-xl shadow-lg"
                style={{
                  width: larguraPalco,
                  height: larguraPalco * (formato.h / formato.w),
                  background: fundoCss,
                }}
                onPointerDown={() => setSelecionado(null)}
              >
                {doc.layers.map((l) =>
                  !l.visivel ? null : (
                    <div
                      key={l.id}
                      onPointerDown={(e) => arrastar(e, l, "mover")}
                      className={`absolute ${l.travado ? "cursor-not-allowed" : "cursor-move"} ${
                        selecionado === l.id ? "outline outline-2 outline-primary" : ""
                      }`}
                      style={{
                        left: l.x * escala,
                        top: l.y * escala,
                        width: l.w * escala,
                        height: l.h * escala,
                        opacity: l.opacity,
                        transform: `rotate(${l.rotation}deg)`,
                      }}
                    >
                      {l.type === "texto" && (
                        <span
                          style={{
                            display: "block",
                            color: (l as TextLayer).cor,
                            fontFamily: (l as TextLayer).fonte,
                            fontSize: (l as TextLayer).tamanho * escala,
                            fontWeight: (l as TextLayer).peso,
                            textAlign: (l as TextLayer).alinhamento,
                            lineHeight: (l as TextLayer).lineHeight,
                            letterSpacing: (l as TextLayer).letterSpacing * escala,
                            textTransform: (l as TextLayer).maiusculas ? "uppercase" : "none",
                            textShadow: (l as TextLayer).sombra ? "0 2px 12px rgba(0,0,0,.45)" : "none",
                            whiteSpace: "pre-wrap",
                            overflowWrap: "break-word",
                          }}
                        >
                          {(l as TextLayer).texto}
                        </span>
                      )}
                      {l.type === "imagem" && (
                        <img
                          src={(l as ImageLayer).src}
                          alt={l.nome}
                          draggable={false}
                          className="size-full object-cover"
                          style={{ borderRadius: (l as ImageLayer).radius * escala }}
                        />
                      )}
                      {l.type === "forma" && (
                        <div
                          className="size-full"
                          style={{
                            background: (l as ShapeLayer).fill,
                            borderRadius:
                              (l as ShapeLayer).forma === "circulo"
                                ? "9999px"
                                : (l as ShapeLayer).radius * escala,
                          }}
                        />
                      )}
                      {selecionado === l.id && !l.travado && (
                        <span
                          onPointerDown={(e) => arrastar(e, l, "redimensionar")}
                          className="absolute -bottom-1.5 -right-1.5 size-3 cursor-se-resize rounded-full bg-primary"
                        />
                      )}
                    </div>
                  ),
                )}
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              {formato.nome} · {formato.w}×{formato.h}px · {formato.rede}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Palette className="size-4" /> Fundo da arte
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="color"
                value={doc.fundo}
                onChange={(e) => aplicar({ ...doc, fundo: e.target.value })}
                className="size-9 cursor-pointer rounded-lg border border-border bg-transparent"
              />
              <input
                type="color"
                value={doc.fundoFim}
                onChange={(e) => aplicar({ ...doc, fundoFim: e.target.value })}
                className="size-9 cursor-pointer rounded-lg border border-border bg-transparent"
                disabled={!doc.fundoGradiente}
              />
              <label className="flex items-center gap-2 text-xs">
                <Switch
                  checked={doc.fundoGradiente}
                  onCheckedChange={(v) => aplicar({ ...doc, fundoGradiente: v })}
                />
                Gradiente
              </label>
            </div>
          </div>
        </div>

        {/* Coluna direita: propriedades + biblioteca */}
        <div className="space-y-4">
          <Tabs defaultValue="props">
            <TabsList className="w-full">
              <TabsTrigger value="props" className="flex-1">
                Propriedades
              </TabsTrigger>
              <TabsTrigger value="lib" className="flex-1">
                Biblioteca
              </TabsTrigger>
            </TabsList>

            <TabsContent value="props" className="mt-3 space-y-3 rounded-2xl border border-border bg-card p-4">
              {!camada && (
                <p className="text-xs text-muted-foreground">
                  Selecione uma camada no palco ou na lista para editar suas propriedades.
                </p>
              )}
              {camada && (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Nome da camada</Label>
                    <Input
                      className="h-8"
                      value={camada.nome}
                      onChange={(e) => atualizarLayer(camada.id, { nome: e.target.value })}
                    />
                  </div>

                  {camada.type === "texto" && (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs">Texto</Label>
                        <Textarea
                          rows={3}
                          value={camada.texto}
                          onChange={(e) => atualizarLayer(camada.id, { texto: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Fonte</Label>
                        <Select
                          value={camada.fonte}
                          onValueChange={(v) => atualizarLayer(camada.id, { fonte: v })}
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FONTES.map((f) => (
                              <SelectItem key={f.id} value={f.id}>
                                {f.nome}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Cor</Label>
                          <input
                            type="color"
                            value={camada.cor}
                            onChange={(e) => atualizarLayer(camada.id, { cor: e.target.value })}
                            className="h-8 w-full cursor-pointer rounded-lg border border-border bg-transparent"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Alinhamento</Label>
                          <Select
                            value={camada.alinhamento}
                            onValueChange={(v) =>
                              atualizarLayer(camada.id, { alinhamento: v as TextLayer["alinhamento"] })
                            }
                          >
                            <SelectTrigger className="h-8">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="left">Esquerda</SelectItem>
                              <SelectItem value="center">Centro</SelectItem>
                              <SelectItem value="right">Direita</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <PropSlider
                        label={`Tamanho: ${camada.tamanho}px`}
                        value={camada.tamanho}
                        min={16}
                        max={220}
                        onChange={(v) => atualizarLayer(camada.id, { tamanho: v })}
                      />
                      <PropSlider
                        label={`Peso: ${camada.peso}`}
                        value={camada.peso}
                        min={300}
                        max={900}
                        step={100}
                        onChange={(v) => atualizarLayer(camada.id, { peso: v })}
                      />
                      <PropSlider
                        label={`Entrelinha: ${camada.lineHeight.toFixed(2)}`}
                        value={Math.round(camada.lineHeight * 100)}
                        min={80}
                        max={200}
                        onChange={(v) => atualizarLayer(camada.id, { lineHeight: v / 100 })}
                      />
                      <PropSlider
                        label={`Espaçamento: ${camada.letterSpacing}px`}
                        value={camada.letterSpacing}
                        min={-4}
                        max={20}
                        onChange={(v) => atualizarLayer(camada.id, { letterSpacing: v })}
                      />
                      <label className="flex items-center justify-between text-xs">
                        Maiúsculas
                        <Switch
                          checked={camada.maiusculas}
                          onCheckedChange={(v) => atualizarLayer(camada.id, { maiusculas: v })}
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs">
                        Sombra no texto
                        <Switch
                          checked={camada.sombra}
                          onCheckedChange={(v) => atualizarLayer(camada.id, { sombra: v })}
                        />
                      </label>
                    </>
                  )}

                  {camada.type === "forma" && (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs">Cor</Label>
                        <input
                          type="color"
                          value={camada.fill}
                          onChange={(e) => atualizarLayer(camada.id, { fill: e.target.value })}
                          className="h-8 w-full cursor-pointer rounded-lg border border-border bg-transparent"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Formato</Label>
                        <Select
                          value={camada.forma}
                          onValueChange={(v) =>
                            atualizarLayer(camada.id, { forma: v as ShapeLayer["forma"] })
                          }
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="retangulo">Retângulo</SelectItem>
                            <SelectItem value="circulo">Círculo</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <PropSlider
                        label={`Cantos: ${camada.radius}px`}
                        value={camada.radius}
                        min={0}
                        max={200}
                        onChange={(v) => atualizarLayer(camada.id, { radius: v })}
                      />
                    </>
                  )}

                  {camada.type === "imagem" && (
                    <PropSlider
                      label={`Cantos: ${camada.radius}px`}
                      value={camada.radius}
                      min={0}
                      max={300}
                      onChange={(v) => atualizarLayer(camada.id, { radius: v })}
                    />
                  )}

                  <PropSlider
                    label={`Opacidade: ${Math.round(camada.opacity * 100)}%`}
                    value={Math.round(camada.opacity * 100)}
                    min={10}
                    max={100}
                    onChange={(v) => atualizarLayer(camada.id, { opacity: v / 100 })}
                  />
                  <PropSlider
                    label={`Rotação: ${camada.rotation}°`}
                    value={camada.rotation}
                    min={-180}
                    max={180}
                    onChange={(v) => atualizarLayer(camada.id, { rotation: v })}
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" onClick={() => duplicarCamada(camada.id)}>
                      <Copy className="size-4" /> Duplicar
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => remover(camada.id)}>
                      <Trash2 className="size-4" /> Excluir
                    </Button>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="lib" className="mt-3 space-y-4 rounded-2xl border border-border bg-card p-4">
              <div>
                <p className="text-sm font-medium">Artes salvas</p>
                {biblioteca.length === 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Nenhuma arte salva ainda. Use “Salvar na biblioteca”.
                  </p>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {biblioteca.map((a) => (
                    <div key={a.id} className="space-y-1">
                      <button
                        onClick={() => {
                          aplicar(a.doc);
                          setNomeArte(a.nome);
                          toast.success("Arte carregada no editor.");
                        }}
                        className="block w-full overflow-hidden rounded-xl border border-border hover:border-primary"
                      >
                        <img src={a.thumb} alt={a.nome} className="w-full" />
                      </button>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[11px]">{a.nome}</span>
                        <button
                          aria-label="Remover arte"
                          onClick={() => setBiblioteca(removerDaBiblioteca(a.id))}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-medium">Imagens dos seus posts</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {postsComImagem.map((p) => (
                    <button
                      key={p.id}
                      onClick={() =>
                        adicionar(
                          imagemPadrao(p.imagem_url!, {
                            nome: "Imagem do post",
                            w: formato.w,
                            h: formato.h,
                          }),
                        )
                      }
                      className="overflow-hidden rounded-lg border border-border hover:border-primary"
                    >
                      <img src={p.imagem_url!} alt={p.titulo_curto ?? "Post"} className="aspect-square w-full object-cover" />
                    </button>
                  ))}
                  {postsComImagem.length === 0 && (
                    <p className="col-span-3 text-xs text-muted-foreground">
                      Gere posts com IA para reaproveitar as imagens aqui.
                    </p>
                  )}
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <div className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
            <Badge variant="secondary" className="mb-2">
              Dicas
            </Badge>
            <ul className="space-y-1">
              <li>• Arraste os elementos no palco e use o ponto roxo para redimensionar.</li>
              <li>• Troque o formato a qualquer momento (feed, story, Facebook).</li>
              <li>• Tudo é salvo automaticamente no seu navegador.</li>
            </ul>
          </div>
        </div>
      </div>

      <Dialog open={iaAberta} onOpenChange={setIaAberta}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="size-4" /> Recursos de IA
            </DialogTitle>
            <DialogDescription>
              A IA cria uma imagem de fundo e um título curto e adiciona como camadas na sua arte.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Nicho</Label>
              <Input value={iaNicho} onChange={(e) => setIaNicho(e.target.value)} placeholder="Ex.: clínica de estética" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Palavras-chave</Label>
              <Input
                value={iaPalavras}
                onChange={(e) => setIaPalavras(e.target.value)}
                placeholder="Ex.: harmonização facial, autoestima"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIaAberta(false)}>
              Cancelar
            </Button>
            <Button variant="hero" onClick={gerarComIA} disabled={iaCarregando}>
              {iaCarregando ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Gerar e adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PropSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v ?? value)}
      />
    </div>
  );
}
