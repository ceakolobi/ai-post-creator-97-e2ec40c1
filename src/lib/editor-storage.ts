import type { Documento } from "@/components/editor/editor-types";

const CHAVE_RASCUNHO = "hagoth:editor:rascunho";
const CHAVE_BIBLIOTECA = "hagoth:editor:biblioteca";

export type ArteSalva = {
  id: string;
  nome: string;
  atualizadoEm: string;
  thumb: string;
  doc: Documento;
};

function seguro<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function carregarRascunho(): Documento | null {
  if (typeof window === "undefined") return null;
  return seguro(() => {
    const raw = window.localStorage.getItem(CHAVE_RASCUNHO);
    return raw ? (JSON.parse(raw) as Documento) : null;
  }, null);
}

export function salvarRascunho(doc: Documento) {
  if (typeof window === "undefined") return;
  seguro(() => window.localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(doc)), undefined);
}

export function listarBiblioteca(): ArteSalva[] {
  if (typeof window === "undefined") return [];
  return seguro(() => {
    const raw = window.localStorage.getItem(CHAVE_BIBLIOTECA);
    return raw ? (JSON.parse(raw) as ArteSalva[]) : [];
  }, []);
}

function gravarBiblioteca(itens: ArteSalva[]) {
  if (typeof window === "undefined") return;
  seguro(() => window.localStorage.setItem(CHAVE_BIBLIOTECA, JSON.stringify(itens)), undefined);
}

export function salvarNaBiblioteca(arte: ArteSalva): ArteSalva[] {
  const atuais = listarBiblioteca().filter((a) => a.id !== arte.id);
  const novos = [arte, ...atuais].slice(0, 30);
  gravarBiblioteca(novos);
  return novos;
}

export function removerDaBiblioteca(id: string): ArteSalva[] {
  const novos = listarBiblioteca().filter((a) => a.id !== id);
  gravarBiblioteca(novos);
  return novos;
}
