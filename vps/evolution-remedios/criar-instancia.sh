#!/usr/bin/env bash
# Cria a instância "remedios" (WHATSAPP-BAILEYS), liga o webhook só de MESSAGES_UPSERT na ponte local
# e mostra o QR para ler com o WhatsApp do CHIP DA MÃE (Aparelhos conectados → Conectar aparelho).
# Rode depois de instalar a ponte:  sudo ./criar-instancia.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode com sudo."; exit 1; }
set -a; source /etc/evolution-remedios.env; source /etc/ponte-remedios.env; set +a
URL=http://127.0.0.1:8793
NODE=/opt/evolution-remedios/node/bin/node
H=(-H "apikey: $AUTHENTICATION_API_KEY" -H "Content-Type: application/json")

echo "== Instância"
curl -sS -X POST "$URL/instance/create" "${H[@]}" \
  -d '{"instanceName":"remedios","integration":"WHATSAPP-BAILEYS","qrcode":true,"groupsIgnore":true,"rejectCall":false,"alwaysOnline":false,"readMessages":false,"syncFullHistory":false}' \
  | "$NODE" -e 'let b="";process.stdin.on("data",c=>b+=c).on("end",()=>{try{const j=JSON.parse(b);console.log(j.instance?.instanceName?"   criada":"   "+(j.response?.message??j.message??"ok"))}catch{console.log("   "+b.slice(0,200))}})'

echo "== Webhook → ponte (127.0.0.1:8794, só MESSAGES_UPSERT)"
curl -sS -o /dev/null -w "   HTTP %{http_code}\n" -X POST "$URL/webhook/set/remedios" "${H[@]}" \
  -d "{\"webhook\":{\"enabled\":true,\"url\":\"http://127.0.0.1:${PORTA:-8794}/webhook/$WEBHOOK_SEGREDO\",\"byEvents\":false,\"base64\":false,\"events\":[\"MESSAGES_UPSERT\"]}}"

echo "== QR (vale ~40 s; se expirar, rode este script de novo)"
curl -sS "$URL/instance/connect/remedios" "${H[@]}" | "$NODE" -e '
let b="";process.stdin.on("data",c=>b+=c).on("end",()=>{
  const j=JSON.parse(b); const fs=require("fs");
  if (j.instance?.state==="open") { console.log("   Já está conectado."); return; }
  if (j.base64) { fs.writeFileSync("/root/qr-remedios.png", Buffer.from(j.base64.split(",").pop(),"base64")); console.log("   Imagem: /root/qr-remedios.png"); }
  if (j.code) fs.writeFileSync("/root/qr-remedios.txt", j.code);
  if (j.pairingCode) console.log("   Código de pareamento:", j.pairingCode);
})'
if [ -s /root/qr-remedios.txt ] && command -v qrencode >/dev/null; then qrencode -t ANSIUTF8 < /root/qr-remedios.txt; fi
[ -s /root/qr-remedios.txt ] && ! command -v qrencode >/dev/null && echo "   (para ver o QR no terminal: sudo apt install qrencode, e rode de novo)"
rm -f /root/qr-remedios.txt
echo
echo "Depois de ler o QR, confira:  curl -s $URL/instance/connectionState/remedios -H \"apikey: \$KEY\"  → state: open"
