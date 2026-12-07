#!/usr/bin/env node
// Ponte WhatsApp ⇄ app Remédios, rodando na VPS ao lado da Evolution API "remedios".
//
//  1. Cadência própria do WhatsApp: a cada minuto olha o dia dela (GET /dia) e, para cada bloco
//     com remédio faltando, manda a 1ª mensagem ANTECEDENCIA min antes da hora e repete a cada
//     INTERVALO min enquanto faltar (até JANELA min depois da hora, quando o app passa o que
//     faltou para o próximo bloco). Parou de faltar (ela marcou no app ou respondeu "tomei")
//     → para na hora: a próxima checagem já não vê falta.
//     Também busca os eventos do app (GET /eventos) para mandar a passagem de bloco e o teste.
//  2. Recebe as mensagens dela pelo webhook local da Evolution (MESSAGES_UPSERT) e marca no app:
//     "tomei" → bloco atual inteiro; "tomei a vitamina" → só ela; "não tomei" → passa para o
//     próximo bloco; "o que falta?" → lista. Nome ambíguo → pergunta qual, com números.
//
// Só sai para a internet (Supabase). Escuta só em 127.0.0.1. Sem dependências (Node 18+).
// Nunca dá conselho médico: todo texto que ela recebe é fixo aqui ou vem do app.
import http from "node:http";

const env = (k, padrao) => {
  const v = process.env[k] ?? padrao;
  if (v === undefined || v === "") { console.error(`falta a variável ${k}`); process.exit(1); }
  return v;
};
const API = env("REMEDIOS_API_URL").replace(/\/$/, "");
const CHAVE = env("REMEDIOS_API_KEY");
const EVO = env("EVOLUTION_URL", "http://127.0.0.1:8793").replace(/\/$/, "");
const EVO_CHAVE = env("EVOLUTION_API_KEY");
const INSTANCIA = env("EVOLUTION_INSTANCIA", "remedios");
const NUMERO_MAE = env("NUMERO_MAE").replace(/\D/g, "");
const PORTA = Number(env("PORTA", "8794"));
const SEGREDO = env("WEBHOOK_SEGREDO");
const POLL = Number(env("POLL_SEGUNDOS", "60")) * 1000;
// Cadência do WhatsApp (minutos). Os lembretes do Lembretes/push seguem a do app (5 em 5).
const ANTECEDENCIA = Number(env("WHATSAPP_ANTECEDENCIA_MIN", "5"));
const INTERVALO = Number(env("WHATSAPP_INTERVALO_MIN", "3"));
const JANELA = Number(env("WHATSAPP_JANELA_MIN", "60"));
// Lembretes do app que também vão por WhatsApp (por número do aviso). Vazio: só a cadência acima.
const AVISOS = new Set((process.env.WHATSAPP_AVISOS ?? "").split(",").map((n) => n.trim()).filter(Boolean).map(Number));

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---- App Remédios ----------------------------------------------------------
async function api(metodo, rota, corpo) {
  const r = await fetch(API + rota, {
    method: metodo,
    headers: { Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, dados };
}

// ---- Evolution ---------------------------------------------------------------
async function enviar(numero, texto) {
  const r = await fetch(`${EVO}/message/sendText/${encodeURIComponent(INSTANCIA)}`, {
    method: "POST",
    headers: { apikey: EVO_CHAVE, "Content-Type": "application/json" },
    body: JSON.stringify({ number: numero, text: texto }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`Evolution ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

// ---- Avisos do app → WhatsApp ------------------------------------------------
const DICA = "\n\nResponda *tomei* quando tomar, ou *não tomei*.";
export function textoDoAviso(e) {
  if (e.tipo === "teste") return e.texto;
  if (e.tipo === "passou_para_proximo") return e.texto;
  if (e.tipo === "lembrete" && AVISOS.has(e.aviso_n ?? 1)) return e.texto + DICA;
  return null; // lembrete intermediário: só o alarme do Lembretes/push
}

// ---- Cadência própria: antes da hora e de INTERVALO em INTERVALO min enquanto faltar ----
const minutos = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };
const enviadoEm = new Map(); // "dia|bloco" → { ms, n }
export function mensagensDaCadencia(dia, agoraMs = Date.now()) {
  const agora = minutos(dia.agora);
  const saida = [];
  for (const b of dia.blocos ?? []) {
    const faltam = (b.remedios ?? []).filter((r) => r.estado === "falta");
    const chave = `${dia.dia}|${b.bloco}`;
    if (!faltam.length) { enviadoEm.delete(chave); continue; }
    const hora = minutos(b.hora);
    if (agora < hora - ANTECEDENCIA || agora > hora + JANELA) continue;
    const ult = enviadoEm.get(chave);
    if (ult && agoraMs - ult.ms < INTERVALO * 60_000 - 5_000) continue;
    const n = (ult?.n ?? 0) + 1;
    enviadoEm.set(chave, { ms: agoraMs, n });
    const nomes = faltam.map((r) => r.nome);
    const texto = n === 1 && agora < hora
      ? `💊 Daqui a pouco, às ${b.hora}: ${b.bloco}\n` + faltam.map((r) => `• ${r.nome}: ${r.dose}${r.instrucao ? ` (${r.instrucao})` : ""}`).join("\n")
      : n === 1
        ? `💊 Hora d${artigo(b.bloco)}: ${lista(nomes)}. Já tomou?`
        : `💊 Ainda falta${faltam.length > 1 ? "m" : ""} ${faltam.length > 1 ? `${faltam.length} remédios` : nomes[0]} d${artigo(b.bloco)}. Já tomou?`;
    saida.push({ bloco: b.bloco, n, texto: texto + DICA });
  }
  // esquece blocos de outros dias
  for (const k of enviadoEm.keys()) if (!k.startsWith(`${dia.dia}|`)) enviadoEm.delete(k);
  return saida;
}

let cadenciando = false;
async function cadencia() {
  if (cadenciando) return;
  cadenciando = true;
  try {
    const { status, dados } = await api("GET", "/dia");
    if (status !== 200) { log("dia: HTTP", status, dados?.erro ?? ""); return; }
    for (const m of mensagensDaCadencia(dados)) {
      try { await enviar(NUMERO_MAE, m.texto); log("enviado: cadência", m.bloco, m.n); }
      catch (err) { log("falha ao enviar:", err.message); }
    }
  } catch (err) {
    log("dia: erro", err.message);
  } finally {
    cadenciando = false;
  }
}

let buscando = false;
async function buscarAvisos() {
  if (buscando) return;
  buscando = true;
  try {
    const { status, dados } = await api("GET", "/eventos");
    if (status !== 200) { log("eventos: HTTP", status, dados?.erro ?? ""); return; }
    for (const e of Array.isArray(dados) ? dados : []) {
      const texto = textoDoAviso(e);
      if (!texto) continue;
      try { await enviar(NUMERO_MAE, texto); log("enviado:", e.tipo, e.bloco ?? "", e.aviso_n ?? ""); }
      catch (err) { log("falha ao enviar:", err.message); }
    }
  } catch (err) {
    log("eventos: erro", err.message);
  } finally {
    buscando = false;
  }
}

// ---- WhatsApp dela → app -----------------------------------------------------
export const normalizar = (t) =>
  (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[!?.,;:*_~"']/g, " ").replace(/\s+/g, " ").trim();

// O WhatsApp às vezes tira o 9 do celular brasileiro: compara DDD + últimos 8 dígitos.
export function ehDaMae(numeros) {
  const alvo = NUMERO_MAE;
  return numeros.some((n) => {
    const d = (n ?? "").split("@")[0].replace(/\D/g, "");
    if (d.length < 10) return false;
    return d.slice(-8) === alvo.slice(-8) && d.slice(2, 4) === alvo.slice(2, 4);
  });
}

const SIM = /^(ja tomei|tomei|tomei sim|tomei todos|tomei tudo|tomei os remedios|sim|ok|okay|pronto|feito|ja|👍|✅|👌|✔️|☑️)( sim)?$/u;
const NAO = /^(nao|n|nao tomei|esqueci|nao vou tomar|ainda nao)$/;
const FALTA = /^(o que falta|que falta|falta|faltam|quais|qual|lista|remedios|o que eu tomo|o que tomo agora)$/;

// Ex.: "tomei a vitamina d" → "vitamina d"; "não tomei o aas" → "aas"
export function interpretar(texto) {
  const t = normalizar(texto);
  if (!t) return { acao: "nada" };
  if (SIM.test(t)) return { acao: "tomei_bloco" };
  if (NAO.test(t)) return { acao: "nao_tomei" };
  if (FALTA.test(t)) return { acao: "falta" };
  if (/^\d+$/.test(t)) return { acao: "escolha", n: Number(t) };
  let m = t.match(/^(?:nao tomei|esqueci(?: de tomar)?)\s+(?:o |a |os |as )?(.+)$/);
  if (m) return { acao: "nao_tomei", remedio: m[1] };
  m = t.match(/^(?:ja )?tomei\s+(?:o |a |os |as )?(.+)$/);
  if (m) return { acao: "tomei", remedio: m[1] };
  return { acao: "nao_entendi" };
}

const lista = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}`);
const pendentes = new Map(); // jid → { candidatos, ate }
const ultimaAjuda = new Map(); // jid → ms

async function responder(jid, texto) {
  const r = interpretar(texto);
  const res = async (m, c) => api("POST", m, c);

  if (r.acao === "escolha") {
    const p = pendentes.get(jid);
    const c = p && p.ate > Date.now() ? p.candidatos[r.n - 1] : null;
    if (!c) return "Não entendi o número. Responda *tomei* para marcar todos os remédios de agora.";
    pendentes.delete(jid);
    const { status, dados } = await res("/tomei", { remedio: c.remedio, bloco: c.bloco });
    return status === 200 ? `Pronto, marquei ${c.remedio} ✓` : "Não consegui marcar agora. Tente de novo daqui a pouco.";
  }

  if (r.acao === "tomei_bloco") {
    const { status, dados } = await res("/tomei-bloco", {});
    if (status === 404) return "Agora não falta nenhum remédio ✓";
    if (status !== 200) return "Não consegui marcar agora. Tente de novo daqui a pouco.";
    const n = dados.marcadas?.length ?? 0;
    const feito = n === 1 ? `Pronto, marquei ${dados.marcadas[0]} ✓` : `Pronto, marquei os ${n} remédios d${artigo(dados.bloco)} ✓`;
    const prox = dados.proximo ? `\nO próximo é ${dados.proximo.bloco}, às ${dados.proximo.hora}.` : "";
    return feito + prox;
  }

  if (r.acao === "tomei") {
    const { status, dados } = await res("/tomei", { remedio: r.remedio });
    if (status === 200) return `Pronto, marquei ${lista((dados.marcadas ?? []).map((x) => x.remedio))} ✓`;
    if (status === 409) {
      const candidatos = dados.candidatos ?? [];
      pendentes.set(jid, { candidatos, ate: Date.now() + 15 * 60_000 });
      return "Qual deles você tomou? Responda o número:\n" + candidatos.map((c, i) => `${i + 1}. ${c.remedio}`).join("\n");
    }
    if (status === 404) return "Não achei esse remédio na lista de agora. Responda *tomei* para marcar todos os de agora.";
    return "Não consegui marcar agora. Tente de novo daqui a pouco.";
  }

  if (r.acao === "nao_tomei") {
    const { status, dados } = await res("/nao-tomei", r.remedio ? { remedio: r.remedio } : {});
    if (status === 409) return "Qual deles você não tomou? Escreva o nome, por exemplo: *não tomei a vitamina*.";
    if (status !== 200) return "Tudo bem. Agora não tem remédio para passar para depois.";
    const partes = ["Tudo bem."];
    if (dados.passaram?.length) partes.push(`${lista(dados.passaram)} ${dados.passaram.length > 1 ? "passaram" : "passou"} para ${artigoNome(dados.passou_para)}.`);
    if (dados.nao_tomou?.length) partes.push(`${lista(dados.nao_tomou)} fica para amanhã.`);
    return partes.join(" ");
  }

  if (r.acao === "falta") {
    const { status, dados } = await api("GET", "/dia");
    if (status !== 200) return "Não consegui ver a lista agora. Tente de novo daqui a pouco.";
    const b = (dados.blocos ?? []).find((x) => x.bloco === dados.bloco_atual);
    const faltam = (b?.remedios ?? []).filter((x) => x.estado === "falta");
    if (!faltam.length) return "Agora não falta nenhum remédio ✓";
    return `Falta${faltam.length > 1 ? "m" : ""} n${artigo(b.bloco)} (${b.hora}):\n` +
      faltam.map((x) => `• ${x.nome}: ${x.dose}${x.instrucao ? ` (${x.instrucao})` : ""}`).join("\n");
  }

  if (r.acao === "nao_entendi") {
    const antes = ultimaAjuda.get(jid) ?? 0;
    if (Date.now() - antes < 30 * 60_000) return null; // não fica respondendo conversa
    ultimaAjuda.set(jid, Date.now());
    return "Sou o lembrete dos remédios 💊\nResponda *tomei* quando tomar, *não tomei* se não for tomar agora, ou *o que falta?*";
  }
  return null;
}

// "Café da manhã" → "o Café da manhã"; "Tarde" → "a Tarde"
const FEM = /^(tarde|noite|manha|ceia|madrugada)/;
function artigo(nome = "") { return (FEM.test(normalizar(nome)) ? "a " : "o ") + nome; }
function artigoNome(nome = "") { return artigo(nome); }

// Mensagens recebidas pelo webhook da Evolution
const vistos = new Set();
export function extrair(corpo) {
  const evento = (corpo?.event ?? "").toLowerCase().replace("_", ".");
  if (evento && evento !== "messages.upsert") return [];
  const itens = Array.isArray(corpo?.data) ? corpo.data : corpo?.data?.messages ?? [corpo?.data];
  return itens.filter(Boolean).map((d) => {
    const k = d.key ?? {};
    const m = d.message ?? {};
    return {
      id: k.id,
      jid: k.remoteJid,
      deMim: k.fromMe === true,
      grupo: (k.remoteJid ?? "").endsWith("@g.us"),
      numeros: [k.remoteJid, k.remoteJidAlt, k.senderPn, k.participant, d.senderPn].filter(Boolean),
      texto: m.conversation ?? m.extendedTextMessage?.text ?? m.reactionMessage?.text ?? null,
      audio: !!m.audioMessage,
      quando: Number(d.messageTimestamp ?? 0) * 1000,
    };
  });
}

async function tratarWebhook(corpo) {
  for (const msg of extrair(corpo)) {
    if (!msg.id || msg.deMim || msg.grupo || vistos.has(msg.id)) continue;
    vistos.add(msg.id);
    if (vistos.size > 1000) vistos.delete(vistos.values().next().value);
    if (!ehDaMae(msg.numeros)) { log("mensagem de outro número ignorada"); continue; }
    if (msg.quando && Date.now() - msg.quando > 10 * 60_000) continue; // reconexão: não reprocessa antigas
    let resposta;
    try {
      resposta = msg.audio
        ? "Não consigo ouvir áudio 🙈 Escreva *tomei* quando tomar."
        : await responder(msg.jid, msg.texto);
    } catch (err) {
      log("erro ao tratar:", err.message);
      resposta = "Não consegui marcar agora. Tente de novo daqui a pouco.";
    }
    log("recebido:", interpretar(msg.texto).acao);
    if (resposta) {
      try { await enviar(msg.jid, resposta); } catch (err) { log("falha ao responder:", err.message); }
    }
  }
}

// ---- Servidor local (só 127.0.0.1) -----------------------------------------
export function iniciar() {
  const srv = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/saude") { res.end("ok"); return; }
    if (req.method !== "POST" || req.url !== `/webhook/${SEGREDO}`) { res.statusCode = 404; res.end(); return; }
    let b = "";
    req.on("data", (c) => { b += c; if (b.length > 1_000_000) req.destroy(); });
    req.on("end", () => {
      res.end("ok");
      let corpo; try { corpo = JSON.parse(b); } catch { return; }
      tratarWebhook(corpo).catch((e) => log("webhook:", e.message));
    });
  });
  srv.listen(PORTA, "127.0.0.1", () =>
    log(`ponte ouvindo em 127.0.0.1:${PORTA}; WhatsApp ${ANTECEDENCIA} min antes, de ${INTERVALO} em ${INTERVALO} min`));
  const ciclo = async () => { await buscarAvisos(); await cadencia(); };
  ciclo();
  setInterval(ciclo, POLL);
  return srv;
}

if (import.meta.url === `file://${process.argv[1]}`) iniciar();
