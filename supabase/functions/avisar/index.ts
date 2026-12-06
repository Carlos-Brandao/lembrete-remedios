// Edge Function chamada pelo pg_cron a cada 5 minutos (ENTREGA.md §3b e §4b).
// 1. processar_blocos() decide os lembretes e as passagens (idempotente) e põe na fila eventos_agente.
// 2. Entrega de cada mensagem:
//    - webhook da rotina do OpenBot, se configurado (10 s); falhou → push e registra o erro;
//    - sem webhook e OpenBot online (buscou mensagens nos últimos 10 min) → fica na fila para ele buscar;
//    - OpenBot fora do ar → push do app.
// 3. Mensagem na fila há mais de 6 min sem o OpenBot buscar → push (o Mac pode ter desligado).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type Evento = {
  id: string;
  paciente_id: string;
  tipo: "lembrete" | "passou_para_proximo" | "teste";
  bloco: string | null;
  faltam: string[];
  texto: string;
  aviso_n: number | null;
  criado_em: string;
};

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`falta a variável ${k}`);
  return v;
};

webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
    return new Response("proibido", { status: 403 });
  }

  const { data: novos, error } = await db.rpc("processar_blocos");
  if (error) return new Response(error.message, { status: 500 });

  // Testes pedidos pelo cuidador e mensagens que ficaram na fila.
  const { data: fila } = await db
    .from("eventos_agente")
    .select("*")
    .is("entregue_em", null)
    .gt("criado_em", new Date(Date.now() - 30 * 60_000).toISOString());

  const porId = new Map<string, Evento>();
  for (const e of [...((novos ?? []) as Evento[]), ...((fila ?? []) as Evento[])]) porId.set(e.id, e);

  const resumo = { webhook: 0, fila: 0, push: 0 };
  for (const e of porId.values()) resumo[await entregar(e)]++;
  return Response.json({ eventos: porId.size, ...resumo });
});

async function entregar(e: Evento): Promise<"webhook" | "fila" | "push"> {
  const { data: integ } = await db
    .from("integracao_openbot")
    .select("webhook_url")
    .eq("paciente_id", e.paciente_id)
    .maybeSingle();

  if (integ?.webhook_url) {
    const erro = await postarWebhook(integ.webhook_url, e);
    if (!erro) {
      await marcar(e, "webhook");
      return "webhook";
    }
    await db
      .from("integracao_openbot")
      .update({ ultimo_erro_em: new Date().toISOString(), ultimo_erro: `OpenBot fora do ar: ${erro}` })
      .eq("paciente_id", e.paciente_id);
  } else {
    const { data: online } = await db.rpc("openbot_online", { p_paciente: e.paciente_id });
    const idadeMin = (Date.now() - new Date(e.criado_em).getTime()) / 60_000;
    if (online && idadeMin < 6) return "fila"; // o agente busca em GET /eventos
  }

  await mandarPush(e);
  await marcar(e, "push");
  return "push";
}

async function postarWebhook(url: string, e: Evento): Promise<string | null> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evento: e.tipo, bloco: e.bloco, faltam: e.faltam, texto: e.texto, aviso: e.aviso_n }),
      signal: AbortSignal.timeout(10_000),
    });
    return r.ok ? null : `HTTP ${r.status}`;
  } catch (err) {
    return (err as Error).name === "TimeoutError" ? "sem resposta em 10 s" : (err as Error).message;
  }
}

async function marcar(e: Evento, canal: "webhook" | "push") {
  await db
    .from("eventos_agente")
    .update({ entregue_em: new Date().toISOString(), canal })
    .eq("id", e.id)
    .is("entregue_em", null);
}

async function mandarPush(e: Evento) {
  const { data: inscricoes } = await db
    .from("inscricoes_push")
    .select("id, endpoint, p256dh, auth")
    .eq("paciente_id", e.paciente_id);

  const payload = JSON.stringify({
    title: e.bloco ? `Remédios · ${e.bloco}` : "Remédios",
    body: e.texto,
    tag: e.bloco ? `bloco-${e.bloco}` : "teste", // substitui o aviso anterior do mesmo bloco
    url: "/",
  });

  for (const s of inscricoes ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 60 * 30, urgency: "high" },
      );
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.from("inscricoes_push").delete().eq("id", s.id); // inscrição expirou
      } else {
        console.error("push falhou", status, err);
      }
    }
  }
}
