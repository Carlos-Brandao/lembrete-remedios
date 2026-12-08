// API do agente "Remédios da mãe" no OpenBot (ENTREGA.md §4b).
// Autenticação: header "Authorization: Bearer rmd_live_…" (só o hash fica no banco; revogada → 401).
//
//   GET  /dia           blocos de hoje, o que falta, bloco atual
//   GET  /amanha        prévia dos blocos e remédios de amanhã (para agendar alarmes)
//   GET  /eventos       mensagens novas para mandar a ela (lembretes, passagens, teste)
//   POST /tomei         { remedio, bloco? }  → marca um remédio (nome aproximado)
//   POST /tomei-bloco   { bloco? }           → marca o bloco atual inteiro (ou o informado)
//   POST /nao-tomei     { remedio?, bloco? } → passa para o próximo bloco (exceções → "não tomou")
//
// Nome ambíguo devolve 409 com { motivo: "ambiguo", candidatos: [...] } para o agente perguntar.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`falta a variável ${k}`);
  return v;
};
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

type Permissoes = { ver_dia?: boolean; marcar?: boolean; cadastro?: boolean };

Deno.serve(async (req) => {
  const chave = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!chave?.startsWith("rmd_live_")) return json({ erro: "chave ausente" }, 401);

  const { data: auth, error: erroAuth } = await db.rpc("agente_autenticar", { p_chave: chave });
  if (erroAuth) return json({ erro: erroAuth.message }, 500);
  const conta = (auth as { paciente_id: string; permissoes: Permissoes; chave_id: string; papel: string }[] | null)?.[0];
  if (!conta) return json({ erro: "chave inválida ou revogada" }, 401);

  const rota = new URL(req.url).pathname.replace(/^.*\/agente/, "") || "/";
  const pode = (p: keyof Permissoes) => conta.permissoes?.[p] === true;
  const corpo = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

  const chamar = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, { p_paciente: conta.paciente_id, ...args });
    if (error) return json({ erro: error.message }, 400);
    const r = data as { ok?: boolean; motivo?: string } | null;
    if (r && r.ok === false) return json(r, r.motivo === "ambiguo" ? 409 : 404);
    return json(r);
  };

  if (req.method === "GET" && rota === "/dia") {
    if (!pode("ver_dia")) return json({ erro: "sem permissão" }, 403);
    return chamar("agente_dia", {});
  }
  if (req.method === "GET" && rota === "/amanha") {
    if (!pode("ver_dia")) return json({ erro: "sem permissão" }, 403);
    return chamar("agente_amanha", {});
  }
  if (req.method === "GET" && rota === "/eventos") {
    if (!pode("ver_dia")) return json({ erro: "sem permissão" }, 403);
    return chamar("agente_eventos", { p_chave: conta.chave_id });
  }
  if (req.method === "POST" && ["/tomei", "/tomei-bloco", "/nao-tomei"].includes(rota)) {
    if (!pode("marcar")) return json({ erro: "sem permissão" }, 403);
    if (rota === "/tomei") {
      if (!texto(corpo.remedio)) return json({ erro: "informe remedio" }, 400);
      return chamar("agente_tomei", { p_remedio: texto(corpo.remedio), p_bloco: texto(corpo.bloco) });
    }
    if (rota === "/tomei-bloco") return chamar("agente_tomei_bloco", { p_bloco: texto(corpo.bloco) });
    return chamar("agente_nao_tomei", { p_remedio: texto(corpo.remedio), p_bloco: texto(corpo.bloco) });
  }
  return json({ erro: "rota não encontrada" }, 404);
});
