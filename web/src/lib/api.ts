// Única porta do app para o banco. A paciente entra com e-mail e senha uma vez (ou pelo link /?k=<token>);
// o token fica guardado no aparelho e é ele que as funções dela conferem.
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
  /** Fase 2: nome do bloco de onde a dose veio (só quando adiada). */
  adiado_de?: string | null;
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

/** Abre a sessão com usuário (ex.: "sheila") ou e-mail, e senha. Serve para a paciente e o cuidador. */
async function entrarComSenha(usuario: string, senha: string): Promise<void> {
  if (usuario.includes("@")) {
    const { error } = await supabase.auth.signInWithPassword({ email: usuario, password: senha });
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await supabase.functions.invoke("entrar", { body: { usuario, senha } });
    if (error || !data?.access_token) throw new Error("Invalid login credentials");
    const r = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    if (r.error) throw new Error(r.error.message);
  }
}

/** Login da paciente. Guarda o token dela no aparelho. */
export async function entrarPaciente(usuario: string, senha: string): Promise<string> {
  await entrarComSenha(usuario, senha);
  return tokenDaSessao();
}

/** Com uma sessão aberta, busca o token do paciente ligado a esta conta. */
export async function tokenDaSessao(): Promise<string> {
  const token = await rpc<string | null>("meu_token", {});
  if (!token) throw new Error("conta sem paciente");
  localStorage.setItem(CHAVE, token);
  return token;
}

export function esquecerToken() {
  localStorage.removeItem(CHAVE);
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const api = {
  hoje: (token: string) => rpc<Dose[]>("hoje", { p_token: token }),
  tomei: (token: string, dose: string) => rpc<void>("tomei", { p_token: token, p_dose: dose }),
  /** Remédio de um bloco que já passou ("não tomado"): ela tomou depois. */
  tomeiAtrasado: (token: string, dose: string) => rpc<void>("tomei_atrasado", { p_token: token, p_dose: dose }),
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

// ===========================================================================
// Fase 2 · área do cuidador (login com link mágico; só funciona para quem é cuidador)
// ===========================================================================

export type IconeBlocoCad = "sunrise" | "coffee" | "sun" | "cloud-sun" | "sunset" | "moon" | "pill";
export type FormaRemedio = "comprimido" | "cápsula" | "gotas" | "ml";

export type BlocoCad = {
  id: string;
  nome: string;
  hora: string; // "08:00:00"
  icone: IconeBlocoCad;
  remedios: { id: string; nome: string }[];
};

export type RemedioCad = {
  id: string;
  nome: string;
  quantidade: number | null;
  forma: FormaRemedio | null;
  dose: string;
  instrucao: string | null;
  pode_adiar: boolean;
  ativo: boolean;
  /** 0=dom..6=sáb; null = todo dia */
  dias_semana: number[] | null;
  horarios: string[];
};

export type RemedioNovo = Omit<RemedioCad, "id" | "dose"> & { id: string | null };

export type StatusOpenBot = {
  chave: string | null;
  permissoes: { ver_dia: boolean; marcar: boolean; cadastro: boolean } | null;
  webhook_url: string | null;
  ultimo_contato_em: string | null;
  ultimo_erro: { em: string; erro: string } | null;
  /** Chaves ativas: "alarme" = Mac (Lembretes); "whatsapp" = ponte na VPS. */
  chaves?: { papel: "alarme" | "whatsapp"; nome: string; prefixo: string; criada_em: string; ultimo_uso_em: string | null }[];
  atividade: (
    | { tipo: "marcou"; em: string; bloco: string; marcadas: number; total: number }
    | { tipo: "avisos"; em: string; de: string; bloco: string; quantos: number; canal: string | null }
  )[];
};

export const cuidador = {
  entrarComSenha,
  entrar: async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/cuidador`, shouldCreateUser: false },
    });
    if (error) throw new Error(error.message);
  },
  sair: () => supabase.auth.signOut(),
  meuUsuario: () => rpc<string | null>("meu_usuario_cuidador", {}),
  definirUsuario: (usuario: string) => rpc<string>("definir_usuario_cuidador", { p_usuario: usuario }),
  definirSenha: async (senha: string) => {
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) throw new Error(error.message);
  },

  listarBlocos: () => rpc<BlocoCad[]>("listar_blocos", {}),
  salvarBloco: (b: { id: string | null; nome: string; hora: string; icone: IconeBlocoCad; remedios: string[] }) =>
    rpc<string>("salvar_bloco", {
      p_id: b.id, p_nome: b.nome, p_hora: b.hora, p_icone: b.icone, p_remedios: b.remedios,
    }),
  excluirBloco: (id: string) => rpc<void>("excluir_bloco", { p_id: id }),

  listarRemedios: () => rpc<RemedioCad[]>("listar_remedios", {}),
  salvarRemedio: (r: RemedioNovo) =>
    rpc<string>("salvar_remedio", {
      p_id: r.id, p_nome: r.nome, p_quantidade: r.quantidade, p_forma: r.forma, p_instrucao: r.instrucao,
      p_pode_adiar: r.pode_adiar, p_ativo: r.ativo, p_horarios: r.horarios, p_dias_semana: r.dias_semana,
    }),
  pausarRemedio: (id: string, ativo: boolean) => rpc<void>("pausar_remedio", { p_id: id, p_ativo: ativo }),
  excluirRemedio: (id: string) => rpc<void>("excluir_remedio", { p_id: id }),

  statusOpenBot: () => rpc<StatusOpenBot>("status_openbot", {}),
  criarChave: () => rpc<string>("criar_chave_agente", {}),
  revogarChave: () => rpc<void>("revogar_chave_agente", {}),
  criarChaveWhatsApp: () => rpc<string>("criar_chave_agente", { p_papel: "whatsapp" }),
  revogarChaveWhatsApp: () => rpc<void>("revogar_chave_agente", { p_papel: "whatsapp" }),
  salvarWebhook: (url: string | null) => rpc<void>("salvar_openbot", { p_webhook_url: url }),
  enviarTeste: () => rpc<void>("enviar_teste_openbot", {}),
};
