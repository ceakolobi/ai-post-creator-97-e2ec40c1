import { supabase } from "@/integrations/supabase/client";
import { renderDocumento } from "@/components/editor/render";
import { criarArte } from "@/lib/modelos-arte";
import type { ArteSalva } from "@/lib/nichos-arte";
import type { MarcaConfig } from "@/lib/logo";

export type MarcaDaArte = { nome: string; logo: MarcaConfig | null };

const FONTES = [
  "400 40px Anton",
  "500 40px 'Playfair Display'",
  ...[400, 500, 600, 700, 800].map((p) => `${p} 40px Poppins`),
];

function carregar(src: string) {
  return new Promise<HTMLImageElement>((ok, erro) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => erro(new Error("Não conseguimos carregar a imagem."));
    img.src = src;
  });
}

type Zona = { x0: number; x1: number; y: number; h: number; maxW: number; base?: boolean };
/** Lugar livre para o logo em cada modelo. */
function zonaDoLogo(modelo: string): Zona {
  if (modelo === "cartaz") return { x0: 56, x1: 1024, y: 1294, h: 110, maxW: 324, base: true };
  if (modelo === "lateral") return { x0: 636, x1: 1040, y: 48, h: 110, maxW: 300 };
  if (modelo === "circulo") return { x0: 48, x1: 1032, y: 48, h: 84, maxW: 210 };
  if (modelo === "moldura") return { x0: 370, x1: 710, y: 92, h: 90, maxW: 300 };
  if (modelo === "editorial") return { x0: 80, x1: 1000, y: 80, h: 100, maxW: 300 };
  return { x0: 56, x1: 1024, y: 56, h: 110, maxW: 324 };
}

/** Claridade média de 0 a 1 e quanto da área é opaca. */
function medir(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const { data } = ctx.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  let soma = 0;
  let peso = 0;
  const lin = (v: number) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  for (let i = 0; i < data.length; i += 16) {
    const a = data[i + 3]! / 255;
    soma += a * (0.2126 * lin(data[i]!) + 0.7152 * lin(data[i + 1]!) + 0.0722 * lin(data[i + 2]!));
    peso += a;
  }
  return { luz: peso ? soma / peso : 0, opaco: peso / (data.length / 16) };
}

function desenharLogo(ctx: CanvasRenderingContext2D, img: HTMLImageElement, marca: MarcaConfig, modelo: string) {
  const zona = zonaDoLogo(modelo);
  const nw = img.naturalWidth || 300;
  const nh = img.naturalHeight || 150;
  const pedido = (Math.min(30, Math.max(14, marca.tamanho)) / 100) * 1080;
  const k = Math.min(Math.min(pedido, zona.maxW) / nw, zona.h / nh);
  const w = nw * k;
  const h = nh * k;
  const lado = modelo === "moldura" || marca.posicao === "centro" ? "centro" : marca.posicao.endsWith("esquerda") ? "esq" : "dir";
  // No Círculo o centro é da foto.
  const x =
    lado === "esq" ? zona.x0 : lado === "dir" || modelo === "circulo" ? zona.x1 - w : (zona.x0 + zona.x1 - w) / 2;
  const y = zona.base ? zona.y - h : zona.y;

  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const cc = c.getContext("2d")!;
  cc.drawImage(img, 0, 0, c.width, c.height);
  const logo = medir(cc, 0, 0, c.width, c.height);
  const fundo = medir(ctx, x, y, w, h);
  const contraste = (Math.max(logo.luz, fundo.luz) + 0.05) / (Math.min(logo.luz, fundo.luz) + 0.05);

  ctx.save();
  // Logo com pouco contraste ganha uma plaquinha atrás para continuar legível.
  if (logo.opaco < 0.97 && contraste < 3) {
    ctx.fillStyle = logo.luz > 0.35 ? "rgba(18,19,22,0.9)" : "rgba(255,255,255,0.94)";
    ctx.beginPath();
    ctx.roundRect(x - 20, y - 16, w + 40, h + 32, 18);
    ctx.fill();
  }
  ctx.globalAlpha = Math.max(0.6, marca.opacidade / 100);
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
}

/** Desenha a arte inteira, com o logo já dentro da imagem. */
export async function desenharArte(arte: ArteSalva, fotoUrl: string, marca: MarcaDaArte): Promise<HTMLCanvasElement> {
  await Promise.all(FONTES.map((f) => document.fonts.load(f, "Aç"))).catch(() => undefined);
  await carregar(fotoUrl);
  const logo = marca.logo ? await carregar(marca.logo.url).catch(() => null) : null;
  const doc = criarArte(arte.modelo, { ...arte, foto: fotoUrl, marca: logo ? "" : marca.nome });
  const canvas = await renderDocumento(doc);
  if (logo && marca.logo) desenharLogo(canvas.getContext("2d")!, logo, marca.logo, doc.modelo ?? arte.modelo);
  return canvas;
}

const pasta = () => supabase.storage.from("posts-instagram");

/** Monta a arte, guarda na pasta do usuário e devolve o link. */
export async function montarArte(userId: string, arte: ArteSalva, marca: MarcaDaArte): Promise<string> {
  const { data: foto, error: eFoto } = await pasta().createSignedUrl(arte.foto, 600);
  if (eFoto || !foto) throw eFoto ?? new Error("Sem a foto da arte");
  const canvas = await desenharArte(arte, foto.signedUrl, marca);
  const blob = await new Promise<Blob>((ok, erro) =>
    canvas.toBlob((b) => (b ? ok(b) : erro(new Error("Arte vazia"))), "image/jpeg", 0.92),
  );
  const caminho = `${userId}/${crypto.randomUUID()}.jpg`;
  const { error } = await pasta().upload(caminho, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  const { data, error: e2 } = await pasta().createSignedUrl(caminho, 60 * 60 * 24 * 365 * 5);
  if (e2 || !data) throw e2 ?? new Error("Sem link da arte");
  return data.signedUrl;
}
