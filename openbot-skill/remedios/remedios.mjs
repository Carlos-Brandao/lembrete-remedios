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

// A lista é criada se ainda não existir. Cada lembrete guarda no corpo "bloco:<nome>" e, na
// linha seguinte, "dia:<AAAA-MM-DD>" (para não confundir o Café de hoje com o de ontem).
const JXA_LISTA = `
function obterLista(app, nome) {
  const achadas = app.lists.whose({ name: nome })();
  if (achadas.length) return achadas[0];
  app.lists.push(app.List({ name: nome }));
  return app.lists.whose({ name: nome })()[0];
}
function corpo(bloco, dia) { return "bloco:" + bloco + "\\ndia:" + dia; }
function blocoDe(r) { const c = r.body() || ""; return c.startsWith("bloco:") ? c.split("\\n")[0].slice(6) : null; }
function diaDe(r) { const l = (r.body() || "").split("\\n").find(x => x.startsWith("dia:")); return l ? l.slice(4) : null; }
`;

const JXA_CRIAR = JXA_LISTA + `
function run(argv) {
  const [nomeLista, titulo, bloco, dia] = argv;
  const app = Application("Reminders");
  const lista = obterLista(app, nomeLista);
  // Um lembrete aberto por bloco: o novo substitui o anterior (o iPhone toca de novo).
  lista.reminders().filter(r => !r.completed() && blocoDe(r) === bloco).forEach(r => app.delete(r));
  lista.reminders.push(app.Reminder({ name: titulo, body: corpo(bloco, dia), remindMeDate: new Date() }));
  return JSON.stringify({ ok: true });
}`;

// Agenda de uma vez os blocos que ainda vão chegar hoje (alarme na hora do bloco): tocam no
// iPhone dela pelo iCloud mesmo que o Mac esteja dormindo nessa hora.
const JXA_AGENDAR = JXA_LISTA + `
function run(argv) {
  const [nomeLista, json] = argv;
  const app = Application("Reminders");
  const lista = obterLista(app, nomeLista);
  const existentes = lista.reminders().map(r => blocoDe(r) + "|" + diaDe(r));
  const criados = [];
  for (const b of JSON.parse(json)) {
    if (existentes.includes(b.bloco + "|" + b.dia)) continue;
    lista.reminders.push(app.Reminder({ name: b.titulo, body: corpo(b.bloco, b.dia), remindMeDate: new Date(b.quando) }));
    criados.push(b.dia + " " + b.bloco);
  }
  return JSON.stringify(criados);
}`;

const JXA_LER = JXA_LISTA + `
function run(argv) {
  const app = Application("Reminders");
  const lista = obterLista(app, argv[0]);
  const todos = lista.reminders().filter(r => blocoDe(r) !== null);
  return JSON.stringify(todos.map(r => ({ id: r.id(), bloco: blocoDe(r), dia: diaDe(r), concluido: r.completed() })));
}`;

const JXA_APAGAR = JXA_LISTA + `
function run(argv) {
  const app = Application("Reminders");
  const lista = obterLista(app, argv[0]);
  const ids = argv.slice(1);
  lista.reminders().filter(r => ids.includes(r.id())).forEach(r => app.delete(r));
  return JSON.stringify({ ok: true });
}`;

const lembretes = {
  criar: (titulo, bloco, dia) => jxa(JXA_CRIAR, LISTA, titulo, bloco, dia),
  agendar: (blocos) => (blocos.length ? jxa(JXA_AGENDAR, LISTA, JSON.stringify(blocos)) : []),
  ler: () => jxa(JXA_LER, LISTA) ?? [],
  apagar: (ids) => ids.length && jxa(JXA_APAGAR, LISTA, ...ids),
};

// Fuso dela (America/Fortaleza, sem horário de verão). A hora do bloco vira o instante certo
// mesmo que o Mac esteja em outro fuso.
const FUSO = process.env.REMEDIOS_FUSO || "-03:00";
const minutos = (hhmm) => { const [h, m] = String(hhmm).split(":").map(Number); return h * 60 + m; };

const paraAgendar = (dia, b, remedios) => ({
  bloco: b.bloco,
  dia: dia.dia,
  quando: `${dia.dia}T${b.hora}:00${FUSO}`,
  titulo: `💊 ${b.hora} · ${b.bloco}: ` + remedios.map((r) => r.nome).join(", "),
});

/** Blocos de hoje que ainda vão chegar e têm remédio faltando → lembrete com alarme na hora. */
export function blocosParaAgendar(dia) {
  const agora = minutos(dia.agora);
  return (dia.blocos || [])
    .filter((b) => minutos(b.hora) > agora && b.remedios.some((r) => r.estado === "falta"))
    .map((b) => paraAgendar(dia, b, b.remedios.filter((r) => r.estado === "falta")));
}

/** Todos os blocos de amanhã (GET /amanha): o alarme fica no iPhone mesmo que o Mac durma à noite. */
export function blocosDeAmanha(amanha) {
  return (amanha?.blocos || []).filter((b) => b.remedios?.length).map((b) => paraAgendar(amanha, b, b.remedios));
}

// ---- Ciclo da rotina ----
// 1. Lembrete concluído no iPhone dela = "tomei" daquele bloco.
// 2. Lembretes de blocos que já não têm nada faltando são apagados.
// 3. Mensagens novas viram lembrete (alarme no iPhone) e voltam para o agente mandar no chat (o WhatsApp é da ponte na VPS).
async function ciclo() {
  const feito = { marcados_pelo_lembretes: [], lembretes_criados: [], lembretes_agendados: [], mensagens: [], erros: [] };
  let doLembretes = [];
  try {
    doLembretes = lembretes.ler();
  } catch (e) {
    feito.erros.push(`Lembretes: ${e.message}`);
  }

  const { dados: antes } = await api("GET", "/dia");
  // Só vale o lembrete de hoje (ou antigo, sem dia): concluir o de ontem não marca o bloco de hoje.
  const concluidos = doLembretes.filter((r) => r.concluido && (!r.dia || r.dia === antes.dia));
  for (const r of concluidos) {
    const { status, dados } = await api("POST", "/tomei-bloco", { bloco: r.bloco });
    if (status < 300 && dados.marcadas?.length) feito.marcados_pelo_lembretes.push({ bloco: r.bloco, marcadas: dados.marcadas });
  }

  const { dados: dia } = concluidos.length ? await api("GET", "/dia") : { dados: antes };
  const comFalta = new Set((dia.blocos || []).filter((b) => b.remedios.some((x) => x.estado === "falta")).map((b) => b.bloco));
  // Apaga: concluídos; de dias que já passaram; e os de hoje cujo bloco não tem mais nada faltando.
  // Os de amanhã ficam (o dia deles ainda não chegou).
  const deHoje = (r) => !r.dia || r.dia === dia.dia;
  const apagar = doLembretes
    .filter((r) => r.concluido || (r.dia && r.dia < dia.dia) || (deHoje(r) && !comFalta.has(r.bloco)))
    .map((r) => r.id);
  try { lembretes.apagar(apagar); } catch (e) { feito.erros.push(`Lembretes: ${e.message}`); }

  try {
    const { status, dados: amanha } = await api("GET", "/amanha");
    const blocos = [...blocosParaAgendar(dia), ...(status === 200 ? blocosDeAmanha(amanha) : [])];
    feito.lembretes_agendados = lembretes.agendar(blocos) ?? [];
  } catch (e) {
    feito.erros.push(`Lembretes: ${e.message}`);
  }

  const { dados: eventos } = await api("GET", "/eventos");
  for (const e of eventos || []) {
    if (e.tipo === "lembrete" || e.tipo === "teste") {
      try {
        lembretes.criar(e.texto, e.bloco || "teste", dia.dia);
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
