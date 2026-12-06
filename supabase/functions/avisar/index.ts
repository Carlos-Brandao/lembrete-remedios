// Edge Function chamada pelo pg_cron a cada 5 minutos.
// Pergunta ao banco quais avisos mandar agora (avisos_pendentes) e manda Web Push.
// WhatsApp (fase 2) fica em avisarWhatsApp(), hoje só registra no log.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type Aviso = {
  paciente_id: string;
  horario_id: string;
  horario: string;
  remedios: string[];
  aviso_n: number;
  mandar_push: boolean;
  avisar_cuidador: boolean;
};

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`falta a variável ${k}`);
  return v;
};

webpush.setVapidDetails(
  env("VAPID_SUBJECT"), // ex.: "mailto:voce@exemplo.com"
  env("VAPID_PUBLIC_KEY"),
  env("VAPID_PRIVATE_KEY"),
);

const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
    return new Response("proibido", { status: 403 });
  }

  const { data, error } = await db.rpc("avisos_pendentes");
  if (error) return new Response(error.message, { status: 500 });
  const avisos = (data ?? []) as Aviso[];

  let enviados = 0;
  for (const a of avisos) {
    if (a.mandar_push) enviados += await mandarPush(a);
    if (a.aviso_n >= 2 && a.mandar_push) await avisarWhatsApp(a, "paciente");
    if (a.avisar_cuidador) await avisarWhatsApp(a, "cuidador");
  }
  return Response.json({ avisos: avisos.length, push_enviados: enviados });
});

async function mandarPush(a: Aviso): Promise<number> {
  const { data: inscricoes } = await db
    .from("inscricoes_push")
    .select("id, endpoint, p256dh, auth")
    .eq("paciente_id", a.paciente_id);

  const payload = JSON.stringify({
    title: a.aviso_n > 1 ? `Lembrete: remédios do ${a.horario}` : `Hora dos remédios do ${a.horario}`,
    body: a.remedios.join(", "),
    tag: `horario-${a.horario_id}`, // substitui o aviso anterior do mesmo horário
    url: "/",
  });

  let ok = 0;
  for (const s of inscricoes ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        { TTL: 60 * 30, urgency: "high" },
      );
      ok++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // Inscrição expirou (app removido, permissão tirada): apaga.
      if (status === 404 || status === 410) {
        await db.from("inscricoes_push").delete().eq("id", s.id);
      } else {
        console.error("push falhou", status, e);
      }
    }
  }
  return ok;
}

// FASE 2: mandar pela WhatsApp Cloud API (Meta) com modelo de mensagem aprovado.
// Números ficam em pacientes.whatsapp e pacientes.whatsapp_cuidador.
async function avisarWhatsApp(a: Aviso, para: "paciente" | "cuidador") {
  console.log(`[whatsapp:${para}] ${a.horario}: ${a.remedios.join(", ")} (aviso ${a.aviso_n})`);
}
