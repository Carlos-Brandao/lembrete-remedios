#!/usr/bin/env bash
# Instala a ponte WhatsApp ⇄ app Remédios. Rode na VPS, nesta pasta, depois da Evolution:
#   sudo ./instalar.sh
# Na primeira vez ele cria /etc/ponte-remedios.env e para: preencha com  sudoedit /etc/ponte-remedios.env
# (chave do app e número da mãe) e rode de novo.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Rode com sudo."; exit 1; }
[ -f /etc/evolution-remedios.env ] || { echo "Instale antes a Evolution: ../evolution-remedios/instalar.sh"; exit 1; }

USUARIO=ponte-remedios
ENVF=/etc/ponte-remedios.env
id "$USUARIO" >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin "$USUARIO"
install -d -m 0755 /opt/ponte-remedios
install -m 0644 ponte.mjs /opt/ponte-remedios/ponte.mjs

if [ ! -f "$ENVF" ]; then
  EVO_KEY=$(grep -m1 '^AUTHENTICATION_API_KEY=' /etc/evolution-remedios.env | cut -d= -f2-)
  umask 077
  cat > "$ENVF" <<ENV
# Endereço da API do agente: na área do cuidador → OpenBot (termina em /functions/v1/agente)
REMEDIOS_API_URL=
# Chave do WhatsApp: área do cuidador → OpenBot → WhatsApp (VPS) → Gerar chave. Começa com rmd_live_
REMEDIOS_API_KEY=
# Número do WhatsApp DELA (quem recebe os avisos e responde "tomei"), com DDI e DDD. Ex.: 5585999999999
NUMERO_MAE=
# Cadência do WhatsApp (minutos): 1ª mensagem antes da hora, repete enquanto faltar, até a janela
WHATSAPP_ANTECEDENCIA_MIN=5
WHATSAPP_INTERVALO_MIN=3
WHATSAPP_JANELA_MIN=60
# --- preenchido pelo instalador; não precisa mexer ---
EVOLUTION_URL=http://127.0.0.1:8793
EVOLUTION_INSTANCIA=remedios
EVOLUTION_API_KEY=$EVO_KEY
PORTA=8794
WEBHOOK_SEGREDO=$(openssl rand -hex 16)
POLL_SEGUNDOS=60
ENV
  chown root:"$USUARIO" "$ENVF"; chmod 640 "$ENVF"
  echo "Criei $ENVF. Preencha REMEDIOS_API_URL, REMEDIOS_API_KEY e NUMERO_MAE com:"
  echo "   sudoedit $ENVF"
  echo "e rode este instalador de novo."
  exit 0
fi

for v in REMEDIOS_API_URL REMEDIOS_API_KEY NUMERO_MAE; do
  grep -qE "^$v=.+" "$ENVF" || { echo "Falta preencher $v em $ENVF (sudoedit $ENVF)"; exit 1; }
done

install -m 0644 ponte-remedios.service /etc/systemd/system/ponte-remedios.service
systemctl daemon-reload
systemctl enable --now ponte-remedios
systemctl restart ponte-remedios
sleep 2
systemctl --no-pager --lines=5 status ponte-remedios || true
curl -fsS http://127.0.0.1:8794/saude >/dev/null && echo "Ponte no ar." || echo "A ponte não respondeu; veja: journalctl -u ponte-remedios -f"
echo "Próximo passo: ../evolution-remedios/criar-instancia.sh"
