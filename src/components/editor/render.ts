import { tamanhoFormato, type Documento, type TextLayer } from "./editor-types";

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não foi possível carregar uma imagem da arte."));
    img.src = src;
  });
}

function caminhoArredondado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const raio = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + w, y, x + w, y + h, raio);
  ctx.arcTo(x + w, y + h, x, y + h, raio);
  ctx.arcTo(x, y + h, x, y, raio);
  ctx.arcTo(x, y, x + w, y, raio);
  ctx.closePath();
}

export function quebrarLinhas(
  ctx: CanvasRenderingContext2D,
  texto: string,
  largura: number,
): string[] {
  const linhas: string[] = [];
  for (const bruto of texto.split("\n")) {
    const palavras = bruto.split(" ");
    let atual = "";
    for (const p of palavras) {
      const teste = atual ? `${atual} ${p}` : p;
      if (ctx.measureText(teste).width > largura && atual) {
        linhas.push(atual);
        atual = p;
      } else {
        atual = teste;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

function desenharTexto(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const texto = l.maiusculas ? l.texto.toUpperCase() : l.texto;
  ctx.font = `${l.peso} ${l.tamanho}px ${l.fonte}`;
  ctx.fillStyle = l.cor;
  ctx.textBaseline = "top";
  ctx.textAlign = l.alinhamento;
  if (l.sombra) {
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = l.tamanho * 0.25;
    ctx.shadowOffsetY = l.tamanho * 0.06;
  }
  const linhas = quebrarLinhas(ctx, texto, l.w);
  const alturaLinha = l.tamanho * l.lineHeight;
  const x = l.alinhamento === "left" ? 0 : l.alinhamento === "right" ? l.w : l.w / 2;
  linhas.forEach((linha, i) => {
    ctx.fillText(linha, x, i * alturaLinha);
  });
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

export async function renderDocumento(doc: Documento, escala = 1): Promise<HTMLCanvasElement> {
  const formato = tamanhoFormato(doc.formato);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(formato.w * escala);
  canvas.height = Math.round(formato.h * escala);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(escala, escala);

  if (doc.fundoGradiente) {
    const g = ctx.createLinearGradient(0, 0, formato.w, formato.h);
    g.addColorStop(0, doc.fundo);
    g.addColorStop(1, doc.fundoFim);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = doc.fundo;
  }
  ctx.fillRect(0, 0, formato.w, formato.h);

  for (const l of doc.layers) {
    if (!l.visivel) continue;
    ctx.save();
    ctx.globalAlpha = l.opacity;
    ctx.translate(l.x + l.w / 2, l.y + l.h / 2);
    ctx.rotate((l.rotation * Math.PI) / 180);
    ctx.translate(-l.w / 2, -l.h / 2);

    if (l.type === "forma") {
      ctx.fillStyle = l.fill;
      if (l.degrade && /^#[0-9a-f]{6}$/i.test(l.fill)) {
        const g = ctx.createLinearGradient(0, 0, 0, l.h);
        g.addColorStop(0, `${l.fill}00`);
        g.addColorStop(0.6, l.fill);
        g.addColorStop(1, l.fill);
        ctx.fillStyle = g;
      }
      if (l.forma === "circulo") {
        ctx.beginPath();
        ctx.ellipse(l.w / 2, l.h / 2, l.w / 2, l.h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        caminhoArredondado(ctx, 0, 0, l.w, l.h, l.radius);
        ctx.fill();
      }
    } else if (l.type === "imagem") {
      try {
        const img = await carregarImagem(l.src);
        caminhoArredondado(ctx, 0, 0, l.w, l.h, l.radius);
        ctx.clip();
        if (l.cobrir) {
          const k = Math.max(l.w / img.naturalWidth, l.h / img.naturalHeight);
          const sw = l.w / k;
          const sh = l.h / k;
          const dentro = (v: number, max: number) => Math.max(0, Math.min(max, v));
          const sx = dentro(img.naturalWidth * (l.focoX ?? 0.5) - sw / 2, img.naturalWidth - sw);
          const sy = dentro(img.naturalHeight * (l.focoY ?? 0.5) - sh * (l.alvoY ?? 0.5), img.naturalHeight - sh);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, l.w, l.h);
        } else {
          ctx.drawImage(img, 0, 0, l.w, l.h);
        }
      } catch {
        /* imagem indisponível: segue sem quebrar a exportação */
      }
    } else {
      desenharTexto(ctx, l);
    }
    ctx.restore();
  }

  return canvas;
}

export async function gerarDataUrl(doc: Documento, escala = 1): Promise<string> {
  const canvas = await renderDocumento(doc, escala);
  return canvas.toDataURL("image/png");
}

export async function baixarArte(doc: Documento, nome: string) {
  const url = await gerarDataUrl(doc, 1);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nome.replace(/[^\w-]+/g, "-").toLowerCase() || "arte"}.png`;
  a.click();
}
