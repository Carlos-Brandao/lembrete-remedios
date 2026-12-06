// Regras do dia, em funções puras (sem React, sem rede). Testes em dia.test.ts.
import type { Dose } from "./api";

export type Bloco = {
  horario_id: string;
  horario: string;
  hora: string; // "08:00:00"
  doses: Dose[];
};

export type EstadoDose = "tomou" | "nao_tomou" | "mais_tarde";

/** "08:00:00" → minutos desde 0h. */
export const minutos = (hora: string) => {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
};

/** "08:00:00" → "8:00". */
export const horaCurta = (hora: string) => {
  const [h, m] = hora.split(":");
  return `${Number(h)}:${m}`;
};

export const minutosAgora = (d = new Date()) => d.getHours() * 60 + d.getMinutes();

/** Agrupa por horario_id e ordena por hora. */
export function agruparBlocos(doses: Dose[]): Bloco[] {
  const mapa = new Map<string, Bloco>();
  for (const d of doses) {
    let b = mapa.get(d.horario_id);
    if (!b) {
      b = { horario_id: d.horario_id, horario: d.horario, hora: d.hora, doses: [] };
      mapa.set(d.horario_id, b);
    }
    b.doses.push(d);
  }
  return [...mapa.values()].sort((a, b) => minutos(a.hora) - minutos(b.hora));
}

export const faltando = (b: Bloco) => b.doses.filter((d) => d.status === "pendente");
export const concluido = (b: Bloco) => b.doses.every((d) => d.status === "tomada");
export const jaChegou = (b: Bloco, agora: number) => minutos(b.hora) <= agora;

/**
 * Bloco atual (AGORA): o primeiro, por hora, com dose faltando e cuja hora já passou.
 * Se nenhum passou, o próximo com dose faltando. Null se não falta nada.
 */
export function blocoAtual(blocos: Bloco[], agora: number): Bloco | null {
  const comFalta = blocos.filter((b) => faltando(b).length > 0);
  return comFalta.find((b) => jaChegou(b, agora)) ?? comFalta[0] ?? null;
}

export function progresso(blocos: Bloco[]) {
  const total = blocos.reduce((n, b) => n + b.doses.length, 0);
  const tomadas = blocos.reduce((n, b) => n + b.doses.filter((d) => d.status === "tomada").length, 0);
  return { tomadas, total, faltam: total - tomadas };
}

/** Estado de uma dose no resumo do dia. */
export function estadoDose(d: Dose, bloco: Bloco, atual: Bloco | null, agora: number): EstadoDose {
  if (d.status === "tomada") return "tomou";
  if (d.status === "esquecida") return "nao_tomou";
  if (bloco.horario_id !== atual?.horario_id && jaChegou(bloco, agora)) return "nao_tomou";
  return "mais_tarde";
}

/** Bloco seguinte (por hora) ao informado, ou null se for o último. */
export function proximoBloco(blocos: Bloco[], b: Bloco): Bloco | null {
  const i = blocos.findIndex((x) => x.horario_id === b.horario_id);
  return i >= 0 ? (blocos[i + 1] ?? null) : null;
}

/** Hora em que o que faltar passa adiante: o menor entre hora + 1 h e a hora do próximo bloco. */
export function prazoPassagem(b: Bloco, proximo: Bloco | null): string {
  let fim = minutos(b.hora) + 60;
  if (proximo) fim = Math.min(fim, minutos(proximo.hora));
  fim = Math.min(fim, 23 * 60 + 59);
  return `${Math.floor(fim / 60)}:${String(fim % 60).padStart(2, "0")}`;
}

// ---- Ícone e cores do bloco (Fase 1: pelo nome) ----

export type IconeBloco = "sunrise" | "coffee" | "sun" | "cloud-sun" | "sunset" | "moon" | "pill";

export const CORES_BLOCO: Record<IconeBloco, { fundo: string; icone: string }> = {
  sunrise: { fundo: "#FFE7B8", icone: "#A35A00" },
  coffee: { fundo: "#F6DCC8", icone: "#8A4B22" },
  sun: { fundo: "#FFD9C4", icone: "#B4432B" },
  "cloud-sun": { fundo: "#DDEBDD", icone: "#2F6B3A" },
  sunset: { fundo: "#F8D6DE", icone: "#9A3554" },
  moon: { fundo: "#E3E0F5", icone: "#4B3F8F" },
  pill: { fundo: "#FFE4D1", icone: "#B4432B" },
};

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function iconeDoBloco(nome: string): IconeBloco {
  const n = normalizar(nome);
  if (n.includes("jejum")) return "sunrise";
  if (n.includes("cafe")) return "coffee";
  if (n.includes("almoco")) return "sun";
  if (n.includes("tarde")) return "cloud-sun";
  if (n.includes("jantar")) return "sunset";
  if (n.includes("dormir") || n.includes("noite")) return "moon";
  return "pill";
}

// ---- Textos ----

export function saudacao(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Bom dia!" : h < 18 ? "Boa tarde!" : "Boa noite!";
}

/** "Sábado, 6 de dezembro". */
export function dataPorExtenso(d = new Date()) {
  const s = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const remediosTexto = (n: number) => `${n} ${n === 1 ? "remédio" : "remédios"}`;

/** Chave do dia (aaaa-mm-dd, hora local) para "Parabéns uma vez por dia". */
export function chaveDia(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "o Almoço", "a Tarde", "o horário Antes de dormir". */
export function comArtigo(nome: string) {
  const n = normalizar(nome).trim();
  if (/^(antes|depois)\b/.test(n)) return `o horário ${nome}`;
  if (/^(tarde|noite|manha|ceia)\b/.test(n)) return `a ${nome}`;
  return `o ${nome}`;
}

/** Selo da dose adiada: "adiado do Café da manhã" (ou só "adiado"). */
export const rotuloAdiado = (de?: string | null) => (de ? `adiado d${comArtigo(de)}` : "adiado");
