#!/usr/bin/env bash
# Instala a Evolution API dos Remédios na VPS, separada da do Mordomo.
# Rode na VPS, nesta pasta:  sudo ./instalar.sh
# Pode rodar de novo: não troca senha nem chave que já existem.
#
# Copia (uma vez) o código já compilado e o Node da instalação do Mordomo em /opt/evolution.
# Nada é compartilhado em execução: usuário, pasta, banco, porta e chave são próprios.
set -euo pipefail
cd "$(dirname "$0")"

ORIGEM=${ORIGEM:-/opt/evolution}
DESTINO=/opt/evolution-remedios
USUARIO=evolution-remedios
BANCO=evolution_remedios
PORTA=8793
ENVF=/etc/evolution-remedios.env

[ "$(id -u)" = 0 ] || { echo "Rode com sudo."; exit 1; }
[ -d "$ORIGEM/app" ] && [ -x "$ORIGEM/node/bin/node" ] || { echo "Não achei $ORIGEM/app e $ORIGEM/node (instalação do Mordomo). Use ORIGEM=/caminho sudo -E ./instalar.sh"; exit 1; }

echo "== Memória da VPS (a Evolution dos Remédios usa até 500 MB):"
free -m
if [ "${SIM:-}" != "1" ]; then
  read -r -p "Tem memória sobrando para mais uma Evolution? [s/N] " ok
  [ "$ok" = "s" ] || [ "$ok" = "S" ] || { echo "Parei. Nada foi mudado."; exit 1; }
fi

echo "== Usuário e pastas"
id "$USUARIO" >/dev/null 2>&1 || useradd --system --home-dir "$DESTINO" --shell /usr/sbin/nologin "$USUARIO"
mkdir -p "$DESTINO"
if [ ! -d "$DESTINO/app" ]; then
  cp -a "$ORIGEM/app" "$DESTINO/app"
  rm -rf "$DESTINO/app/node_modules" "$DESTINO/app/instances" "$DESTINO/app/.env" "$DESTINO/app/store"
fi
[ -d "$DESTINO/node" ] || cp -a "$ORIGEM/node" "$DESTINO/node"
install -m 0644 so-local.cjs "$DESTINO/so-local.cjs"

echo "== Banco $BANCO (usuário próprio, mesmo Postgres)"
if [ ! -f "$ENVF" ]; then
  SENHA_DB=$(openssl rand -hex 24)
  sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
do \$\$ begin
  create role $BANCO login password '$SENHA_DB';
exception when duplicate_object then
  alter role $BANCO login password '$SENHA_DB';
end \$\$;
SQL
  sudo -u postgres psql -tAc "select 1 from pg_database where datname = '$BANCO'" | grep -q 1 \
    || sudo -u postgres createdb -O "$BANCO" "$BANCO"

  echo "== Configuração em $ENVF (chave nova, gerada aqui; não aparece na tela)"
  umask 077
  cat > "$ENVF" <<ENV
SERVER_TYPE=http
SERVER_PORT=$PORTA
SERVER_URL=http://127.0.0.1:$PORTA
AUTHENTICATION_API_KEY=$(openssl rand -hex 24)
AUTHENTICATION_EXPOSE_IN_FETCH_INSTANCES=false
DATABASE_ENABLED=true
DATABASE_PROVIDER=postgresql
DATABASE_CONNECTION_URI=postgresql://$BANCO:$SENHA_DB@127.0.0.1:5432/$BANCO?schema=public
DATABASE_CONNECTION_CLIENT_NAME=$BANCO
DATABASE_SAVE_DATA_INSTANCE=true
DATABASE_SAVE_DATA_NEW_MESSAGE=false
DATABASE_SAVE_MESSAGE_UPDATE=false
DATABASE_SAVE_DATA_CONTACTS=false
DATABASE_SAVE_DATA_CHATS=false
DATABASE_SAVE_DATA_LABELS=false
DATABASE_SAVE_DATA_HISTORIC=false
CACHE_REDIS_ENABLED=false
CACHE_LOCAL_ENABLED=true
WEBHOOK_GLOBAL_ENABLED=false
CONFIG_SESSION_PHONE_CLIENT=Remedios
CONFIG_SESSION_PHONE_NAME=Chrome
QRCODE_LIMIT=30
DEL_INSTANCE=false
TELEMETRY_ENABLED=false
LOG_LEVEL=ERROR,WARN,INFO
ENV
  chown root:"$USUARIO" "$ENVF"; chmod 640 "$ENVF"
else
  echo "== $ENVF já existe: mantido (senha e chave não mudam)"
fi

if [ -f /etc/evolution.env ]; then
  FALTAM=$(comm -23 <(grep -oE '^[A-Z0-9_]+' /etc/evolution.env | sort -u) <(grep -oE '^[A-Z0-9_]+' "$ENVF" | sort -u) || true)
  if [ -n "$FALTAM" ]; then
    echo "== Variáveis que o Mordomo usa e esta não tem (só os nomes; confira se alguma faz falta):"
    echo "$FALTAM" | sed 's/^/   /'
  fi
fi

echo "== Dependências e banco da Evolution (pode levar alguns minutos)"
chown -R "$USUARIO:$USUARIO" "$DESTINO"
# A ponte usa o mesmo Node (só leitura); o app e o .env continuam fechados.
chmod 755 "$DESTINO"; chmod -R o+rX "$DESTINO/node"; chmod 750 "$DESTINO/app"
sudo -u "$USUARIO" -H bash -c "
  set -euo pipefail
  export PATH=$DESTINO/node/bin:\$PATH
  set -a; source <(cat $ENVF); set +a
  cd $DESTINO/app
  npm ci --omit=dev --ignore-scripts --no-audit --no-fund   # sem o prepare (husky), como no Mordomo
  npm rebuild sharp
  npm run db:generate
  npm run db:deploy
" < /dev/null

echo "== Serviço systemd"
install -m 0644 evolution-remedios.service /etc/systemd/system/evolution-remedios.service
if [ -f /etc/systemd/system/evolution.service ]; then
  LINHA=$(grep -m1 '^ExecStart=' /etc/systemd/system/evolution.service | sed "s#$ORIGEM/#$DESTINO/#g")
  [ -n "$LINHA" ] && sed -i "s#^ExecStart=.*#${LINHA//#/\\#}#" /etc/systemd/system/evolution-remedios.service
fi
systemctl daemon-reload
systemctl enable --now evolution-remedios
sleep 5
systemctl --no-pager --lines=5 status evolution-remedios || true

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw deny $PORTA/tcp >/dev/null && ufw deny 8794/tcp >/dev/null
  echo "== UFW: portas $PORTA e 8794 bloqueadas por fora"
fi

echo "== Escutando:"; ss -ltnp | grep ":$PORTA " || echo "   (ainda subindo; veja: journalctl -u evolution-remedios -f)"
echo
echo "Pronto. Próximo passo: ../ponte-remedios/instalar.sh e depois ./criar-instancia.sh"
