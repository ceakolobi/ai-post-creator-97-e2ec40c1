export const REDES_VIDEO = [
  { id: "instagram", nome: "Instagram" },
  { id: "facebook", nome: "Facebook" },
  { id: "youtube", nome: "YouTube" },
  { id: "tiktok", nome: "TikTok" },
] as const;
export type RedeVideo = (typeof REDES_VIDEO)[number]["id"];

export const VOZES = [
  { id: "pt-BR-FranciscaNeural-Female", nome: "Francisca (feminina)" },
  { id: "pt-BR-ThalitaMultilingualNeural-Female", nome: "Thalita (feminina)" },
  { id: "pt-BR-AntonioNeural-Male", nome: "Antônio (masculina)" },
  { id: "no-voice", nome: "Sem narração, só legenda" },
] as const;

export type Video = {
  id: string;
  user_id: string;
  tema: string;
  roteiro: string;
  legenda: string;
  voz: string;
  status: "gerando" | "pronto" | "erro";
  motor_ref: string | null;
  video_path: string | null;
  erro: string | null;
  created_at: string;
};

export type Publicacao = {
  id: string;
  user_id: string;
  video_id: string | null;
  post_id: string | null;
  redes: RedeVideo[];
  agendado_para: string | null;
  status: "enviando" | "agendado" | "publicado" | "parcial" | "erro";
  job_id: string | null;
  erro: string | null;
  created_at: string;
};

export const NOME_STATUS: Record<Publicacao["status"], string> = {
  enviando: "Enviando",
  agendado: "Agendado",
  publicado: "Publicado",
  parcial: "Publicado em parte",
  erro: "Não publicado",
};
