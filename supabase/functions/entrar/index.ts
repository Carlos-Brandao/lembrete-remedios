// Login da paciente por nome de usuário. Recebe { usuario, senha }, acha o e-mail da conta
// no banco (só o service_role pode) e faz o login com senha no Auth. Devolve a sessão
// (access_token e refresh_token), que o app guarda com supabase.auth.setSession.
// Usuário inexistente e senha errada dão a mesma resposta (401), para não revelar quem existe.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`falta a variável ${k}`);
  return v;
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { erro: "método não permitido" });

  let usuario = "", senha = "";
  try {
    const b = await req.json();
    usuario = String(b.usuario ?? "").trim().toLowerCase();
    senha = String(b.senha ?? "");
  } catch { /* corpo inválido cai no 400 abaixo */ }
  if (!usuario || !senha) return json(400, { erro: "faltam usuário e senha" });

  const { data: email, error } = await admin.rpc("email_do_usuario", { p_usuario: usuario });
  if (error) return json(500, { erro: "falha no servidor" });
  if (!email) return json(401, { erro: "usuário ou senha errados" });

  // Cliente novo a cada login, com a chave pública, para a sessão ser a dela e não a do admin.
  const chave = Deno.env.get("SUPABASE_ANON_KEY") ?? req.headers.get("apikey") ?? "";
  const cliente = createClient(env("SUPABASE_URL"), chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error: e2 } = await cliente.auth.signInWithPassword({ email, password: senha });
  if (e2 || !data.session) return json(401, { erro: "usuário ou senha errados" });

  return json(200, { access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
