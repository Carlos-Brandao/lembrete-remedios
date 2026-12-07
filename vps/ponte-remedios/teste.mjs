// Teste da ponte sem VPS: sobe um app e uma Evolution falsos e simula mensagens dela.  node vps/ponte-remedios/teste.mjs
import http from "node:http";
import { spawn } from "node:child_process";
const enviados = [], chamadas = [];
let eventos = [
  { tipo: "lembrete", bloco: "Café da manhã", aviso_n: 1, texto: "☕ Hora do Café da manhã: Voextor e Trezete. Já tomou?" },
  { tipo: "lembrete", bloco: "Café da manhã", aviso_n: 2, texto: "☕ Ainda falta o Café da manhã: 2 remédios. Já tomou?" },
  { tipo: "passou_para_proximo", bloco: "Café da manhã", texto: "Os remédios do Café da manhã passaram para o Almoço." },
];
const app = http.createServer((q, r) => { let b=""; q.on("data",c=>b+=c); q.on("end",()=>{
  const rota = q.url.replace("/functions/v1/agente",""); const c = b?JSON.parse(b):{}; chamadas.push([q.method, rota, c, q.headers.authorization]);
  const j = (s,o)=>{ r.writeHead(s,{"content-type":"application/json"}); r.end(JSON.stringify(o)); };
  if (rota==="/eventos") { const e=eventos; eventos=[]; return j(200,e); }
  if (rota==="/tomei-bloco") return j(200,{ok:true,bloco:"Café da manhã",marcadas:["Voextor 15 mg","Trezete"],proximo:{bloco:"Meio da manhã",hora:"10:00"}});
  if (rota==="/tomei" && c.remedio==="vitamina") return j(409,{ok:false,motivo:"ambiguo",candidatos:[{bloco:"Café da manhã",remedio:"Vitamina D"},{bloco:"Café da manhã",remedio:"Vitamina B12"}]});
  if (rota==="/tomei") return j(200,{ok:true,marcadas:[{bloco:c.bloco??"Café da manhã",remedio:c.remedio==="vitamina d"?"Vitamina D":c.remedio}]});
  if (rota==="/nao-tomei") return j(200,{ok:true,passou_para:"Almoço",passaram:["Voextor 15 mg"],nao_tomou:["Dexfer"]});
  if (rota==="/dia") return j(200,{bloco_atual:"Café da manhã",blocos:[{bloco:"Café da manhã",hora:"08:00",remedios:[{nome:"Voextor 15 mg",dose:"1 comprimido",estado:"falta"},{nome:"Trezete",dose:"1 comprimido",estado:"tomou"}]}]});
  j(404,{});
});}).listen(9701,"127.0.0.1");
const evo = http.createServer((q, r) => { let b=""; q.on("data",c=>b+=c); q.on("end",()=>{ enviados.push({url:q.url, apikey:q.headers.apikey, ...JSON.parse(b)}); r.end("{}"); }); }).listen(9702,"127.0.0.1");
const p = spawn(process.execPath, [new URL("./ponte.mjs", import.meta.url).pathname], { env: { ...process.env,
  REMEDIOS_API_URL:"http://127.0.0.1:9701/functions/v1/agente", REMEDIOS_API_KEY:"rmd_live_teste", EVOLUTION_URL:"http://127.0.0.1:9702",
  EVOLUTION_API_KEY:"evo-teste", NUMERO_MAE:"+55 85 99876-5432", PORTA:"9703", WEBHOOK_SEGREDO:"s3gr3d0", POLL_SEGUNDOS:"60" }, stdio:["ignore","pipe","pipe"] });
let logs=""; p.stdout.on("data",d=>logs+=d); p.stderr.on("data",d=>logs+=d);
const esperar = ms => new Promise(r=>setTimeout(r,ms));
let n=0;
const msg = async (texto, jid="558598765432@s.whatsapp.net", extra={}) => {
  const corpo = { event:"messages.upsert", instance:"remedios", data:{ key:{ remoteJid: jid, fromMe:false, id:"M"+(++n), ...extra.key }, message: extra.message ?? { conversation: texto }, messageTimestamp: Math.floor(Date.now()/1000) } };
  const antes = enviados.length;
  await fetch("http://127.0.0.1:9703/webhook/s3gr3d0", { method:"POST", body: JSON.stringify(corpo) });
  await esperar(250);
  const novos = enviados.slice(antes).map(e=>e.text);
  console.log(`\n» ${texto ?? JSON.stringify(extra.message)}\n  ${novos.join("\n  ").replace(/\n/g,"\n  ") || "(sem resposta)"}`);
};
await esperar(800);
console.log("== avisos enviados:"); enviados.forEach(e=>console.log(" -", e.url, e.apikey, e.number, "|", e.text.replace(/\n/g," ⏎ ")));
await msg("Tomei!");
await msg("tomei a vitamina");
await msg("2");
await msg("Não tomei o Voextor");
await msg("o que falta?");
await msg("bom dia, tudo bem?");
await msg("outra conversa");
await msg(null, undefined, { message: { audioMessage: {} } });
await msg("tomei", "551199999999@s.whatsapp.net");
await msg("tomei", "12345@lid", { key: { remoteJidAlt: "5585998765432@s.whatsapp.net" } });
// repetida (mesmo id) e grupo
const antes = enviados.length;
await fetch("http://127.0.0.1:9703/webhook/s3gr3d0",{method:"POST",body:JSON.stringify({event:"messages.upsert",data:{key:{remoteJid:"558598765432@s.whatsapp.net",fromMe:false,id:"M1"},message:{conversation:"tomei"}}})});
await fetch("http://127.0.0.1:9703/webhook/errado",{method:"POST",body:"{}"}).then(r=>console.log("\nsegredo errado →", r.status));
await esperar(300); console.log("id repetido gerou resposta?", enviados.length>antes);
console.log("\nchaves usadas:", [...new Set(chamadas.map(c=>c[3]))].join(","));
console.log("\nlogs:\n"+logs);
p.kill(); app.close(); evo.close(); process.exit(0);
