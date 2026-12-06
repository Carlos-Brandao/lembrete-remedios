#!/usr/bin/env node
// Cliente da API do app Remédios para o agente do OpenBot (roda no Mac).
// Variáveis: REMEDIOS_API_KEY (obrigatória, rmd_live_…), REMEDIOS_API_URL (endereço da função "agente"),
//            REMEDIOS_LISTA (lista do app Lembretes, padrão "Remédios").
//
//   node remedios.mjs ciclo                 ← a rotina roda isto a cada minuto (ver SKILL.md)
//   node remedios.mjs dia
//   node remedios.mjs eventos
//   node remedios.mjs tomei "<remédio>" [--bloco "<bloco>"]
//   node remedios.mjs tomei-bloco ["<bloco>"]
//   node remedios.mjs nao-tomei ["<remédio>"] [--bloco "<bloco>"]
//
// Sempre imprime JSON. Código de saída 0 = ok; 2 = ambíguo (perguntar a ela); 1 = erro.
import { execFileSync } from "node:child_process";

const CHAVE = process.env.REMEDIOS_API_KEY;
const URL_API = (process.env.REMEDIOS_API_URL || "").replace(/\/$/, "");
const LISTA = process.env.REMEDIOS_LISTA || "Remédios";

function sair(obj, codigo = 0) {
  console.log(JSON.stringify(obj, null, 2));
  process.exit(codigo);
}
if (!CHAVE || !URL_API) sair({ erro: "Defina REMEDIOS_API_KEY e REMEDIOS_API_URL." }, 1);

async function api(metodo, rota, corpo) {
  const r = await fetch(URL_API + rota, {
    method: metodo,
    headers: { Authorization: `Bearer ${CHAVE}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) sair({ erro: "Chave inválida ou revogada. Peça uma chave nova na área do cuidador." }, 1);
  return { status: r.status, dados };
}

// ---- App Lembretes do Mac (sincroniza com o iPhone dela pelo iCloud) via JavaScript for Automation ----
function jxa(codigo, ...args) {
  const saida = execFileSync("osascript", ["-l", "JavaScript", "-e", codigo, ...args], { encoding: "utf8" });
  return saida.trim() ? JSON.parse(saida) : null;
}

const JXA_CRIAR = `
function run(argv) {
  const [nomeLista, titulo, bloco] = argv;
  const app = Application("Reminders");
  const lista = app.lists.byName(nomeLista);
  // Um lembrete aberto por bloco: o novo substitui o anterior (o iPhone toca de novo).
  lista.reminders().filter(r => !r.completed() && r.body() === "bloco:" + bloco).forEach(r => app.delete(r));
  const r = app.Reminder({ name: titulo, body: "bloco:" + bloco, remindMeDate: new Date() });
  lista.reminders.push(r);
  return JSON.stringify({ ok: true });
}`;

const JXA_LER = `
function run(argv) {
  const app = Application("Reminders");
  const lista = app.lists.byName(argv[0]);
  const todos = lista.reminders().filter(r => (r.body() || "").startsWith("bloco:"));
  return JSON.stringify(todos.map(r => ({ id: r.id(), bloco: r.body().slice(6), concluido: r.completed() })));
}`;

const JXA_APAGAR = `
function run(argv) {
  const app = Application("Reminders");
  const lista = app.lists.byName(argv[0]);
  const ids = argv.slice(1);
  lista.reminders().filter(r => ids.includes(r.id())).forEach(r => app.delete(r));
  return JSON.stringify({ ok: true });
}`;

const lembretes = {
  criar: (titulo, bloco) => jxa(JXA_CRIAR, LISTA, titulo, bloco),
  ler: () => jxa(JXA_LER, LISTA) ?? [],
  apagar: (ids) => ids.length && jxa(JXA_APAGAR, LISTA, ...ids),
};

// ---- Ciclo da rotina ----
// 1. Lembrete concluído no iPhone dela = "tomei" daquele bloco.
// 2. Lembretes de blocos que já não têm nada faltando são apagados.
// 3. Mensagens novas viram lembrete (alarme no iPhone) e voltam para o agente mandar no chat/WhatsApp.
async function ciclo() {
  const feito = { marcados_pelo_lembretes: [], lembretes_criados: [], mensagens: [], erros: [] };
  let doLembretes = [];
  try {
    doLembretes = lembretes.ler();
  } catch (e) {
    feito.erros.push(`Lembretes: ${e.message}`);
  }

  const concluidos = doLembretes.filter((r) => r.concluido);
  for (const r of concluidos) {
    const { status, dados } = await api("POST", "/tomei-bloco", { bloco: r.bloco });
    if (status < 300 && dados.marcadas?.length) feito.marcados_pelo_lembretes.push({ bloco: r.bloco, marcadas: dados.marcadas });
  }

  const { dados: dia } = await api("GET", "/dia");
  const comFalta = new Set((dia.blocos || []).filter((b) => b.remedios.some((x) => x.estado === "falta")).map((b) => b.bloco));
  const apagar = doLembretes.filter((r) => r.concluido || !comFalta.has(r.bloco)).map((r) => r.id);
  try { lembretes.apagar(apagar); } catch (e) { feito.erros.push(`Lembretes: ${e.message}`); }

  const { dados: eventos } = await api("GET", "/eventos");
  for (const e of eventos || []) {
    if (e.tipo === "lembrete" || e.tipo === "teste") {
      try {
        lembretes.criar(e.texto, e.bloco || "teste");
        feito.lembretes_criados.push(e.bloco || "teste");
      } catch (err) {
        feito.erros.push(`Lembretes: ${err.message}`);
      }
    }
    feito.mensagens.push({
      tipo: e.tipo,
      bloco: e.bloco,
      aviso: e.aviso_n,
      texto: e.texto,
      // WhatsApp a partir do 3º aviso do bloco (10 min sem marcar) e nas passagens.
      tambem_whatsapp: e.tipo === "passou_para_proximo" || (e.tipo === "lembrete" && (e.aviso_n ?? 0) >= 3),
    });
  }
  sair(feito);
}

// ---- Linha de comando ----
const [cmd, ...resto] = process.argv.slice(2);
const opcao = (nome) => {
  const i = resto.indexOf(`--${nome}`);
  return i >= 0 ? resto.splice(i, 2)[1] : undefined;
};

const respostas = {
  ciclo,
  dia: async () => sair((await api("GET", "/dia")).dados),
  eventos: async () => sair((await api("GET", "/eventos")).dados),
  tomei: async () => {
    const bloco = opcao("bloco");
    const { status, dados } = await api("POST", "/tomei", { remedio: resto.join(" "), bloco });
    sair(dados, status === 409 ? 2 : status < 300 ? 0 : 1);
  },
  "tomei-bloco": async () => {
    const { status, dados } = await api("POST", "/tomei-bloco", { bloco: resto.join(" ") || undefined });
    sair(dados, status < 300 ? 0 : 1);
  },
  "nao-tomei": async () => {
    const bloco = opcao("bloco");
    const { status, dados } = await api("POST", "/nao-tomei", { remedio: resto.join(" ") || undefined, bloco });
    sair(dados, status === 409 ? 2 : status < 300 ? 0 : 1);
  },
};

if (!respostas[cmd]) sair({ erro: `Comando desconhecido: ${cmd ?? "(nenhum)"}`, comandos: Object.keys(respostas) }, 1);
respostas[cmd]().catch((e) => sair({ erro: e.message }, 1));
