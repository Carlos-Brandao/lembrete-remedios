// Única porta do app para o banco. A paciente não faz login: usa o token do link (/?k=<token>).
import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export type Dose = {
  dose_id: string;
  remedio: string;
  dose: string;
  instrucao: string | null;
  horario_id: string;
  horario: string;
  hora: string; // "08:00:00"
  status: "pendente" | "tomada" | "esquecida";
  adiada: boolean;
  pode_adiar: boolean;
};

const CHAVE = "lembrete.token";

/** Lê o token do link na 1ª vez e guarda no aparelho. */
export function pegarToken(): string | null {
  const url = new URL(location.href);
  const k = url.searchParams.get("k");
  if (k) {
    localStorage.setItem(CHAVE, k);
    url.searchParams.delete("k");
    history.replaceState(null, "", url);
  }
  return localStorage.getItem(CHAVE);
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const api = {
  hoje: (token: string) => rpc<Dose[]>("hoje", { p_token: token }),
  tomei: (token: string, dose: string) => rpc<void>("tomei", { p_token: token, p_dose: dose }),
  /** "Tomei todos" de um horário. Devolve quantas marcou. */
  tomeiHorario: (token: string, horario: string) =>
    rpc<number>("tomei_horario", { p_token: token, p_horario: horario }),
  /** Devolve o nome do horário para onde a dose foi (ex.: "Almoço"). */
  tomarDepois: (token: string, dose: string) =>
    rpc<string>("tomar_depois", { p_token: token, p_dose: dose }),
  salvarPush: (token: string, s: PushSubscriptionJSON) =>
    rpc<void>("salvar_push", {
      p_token: token,
      p_endpoint: s.endpoint,
      p_p256dh: s.keys?.p256dh,
      p_auth: s.keys?.auth,
    }),
};
