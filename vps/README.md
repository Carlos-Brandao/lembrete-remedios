# WhatsApp da mãe na VPS (Evolution API própria + ponte)

O chip dela fala com o app Remédios por uma **Evolution API só deste projeto**, separada da do Mordomo:
usuário, pasta, banco, porta e chave próprios. Uma **ponte** ao lado faz a ligação com o app.

```
App Remédios (Supabase)  ◀── a VPS só SAI para a internet ───  ponte-remedios (127.0.0.1:8794)
                                                                   │   ▲ webhook MESSAGES_UPSERT
                                                                   ▼   │
                                                     evolution-remedios (127.0.0.1:8793) ⇄ WhatsApp (chip)
```

- A cada minuto a ponte busca os avisos novos (`GET /eventos`, com a chave de papel **whatsapp**) e manda pelo chip.
  Por padrão vão por WhatsApp o 1º, 3º, 6º, 9º e 12º lembrete de cada bloco, a passagem para o próximo bloco e o teste.
  O Lembretes do iPhone, ligado no Mac, continua tocando em todos.
- Quando ela responde, a Evolution chama a ponte, e a ponte marca no app.
  - "tomei", "ok", "pronto" ou 👍 marcam o bloco de agora inteiro.
  - "tomei a vitamina" marca só um remédio. Se o nome servir para mais de um, a ponte pergunta qual, com números.
  - "não tomei" passa o remédio para o próximo bloco.
  - "o que falta?" mostra a lista.
- Nenhuma porta fica aberta: as duas escutam só em `127.0.0.1` (`so-local.cjs`), e o UFW bloqueia por fora.
- A ponte só responde ao número dela, não dá conselho médico (todo texto é fixo) e não grava as mensagens.
- A Evolution não guarda mensagens nem contatos (`DATABASE_SAVE_DATA_NEW_MESSAGE=false` etc.).

## Antes (no app)

1. Aplique no Supabase as migrações `20261210000000_chave_agente_extensions.sql` e `20261211000000_chaves_por_leitor.sql`.
2. Publique de novo a função `agente`:
   ```bash
   npx supabase functions deploy agente --no-verify-jwt
   ```
3. Na área do cuidador → OpenBot → **WhatsApp do chip dela** → **Gerar chave do WhatsApp**.
   Copie a chave e o endereço. A chave inteira só aparece uma vez.

## Na VPS (uma vez)

Copie esta pasta `vps/` para a VPS, por exemplo com `scp -r vps usuario@vps:~/remedios-vps`, e rode:

1. **Evolution dos Remédios.** Ela copia o código já compilado e o Node de `/opt/evolution`, a do Mordomo, uma vez só, e cria tudo à parte. Antes de continuar, ela mostra `free -m`.
   ```bash
   cd ~/remedios-vps/evolution-remedios && sudo ./instalar.sh
   ```
   No fim ela lista as variáveis que o `/etc/evolution.env` do Mordomo tem e esta não tem. Confira se alguma faz falta.
2. **Ponte.** Na primeira vez ela só cria o `/etc/ponte-remedios.env`.
   ```bash
   cd ~/remedios-vps/ponte-remedios && sudo ./instalar.sh
   ```
   ```bash
   sudoedit /etc/ponte-remedios.env
   ```
   Preencha `REMEDIOS_API_URL`, `REMEDIOS_API_KEY` (a chave do passo 3 acima) e `NUMERO_MAE` (o WhatsApp **dela**, ex.: `5585999999999`). Depois rode o instalador de novo:
   ```bash
   sudo ./instalar.sh
   ```
3. **Instância e QR:**
   ```bash
   cd ~/remedios-vps/evolution-remedios && sudo ./criar-instancia.sh
   ```
   Leia o QR com o WhatsApp do **chip dos Remédios** (Aparelhos conectados → Conectar aparelho).
   Com o `qrencode` instalado, o QR aparece no terminal. Senão, ele fica em `/root/qr-remedios.png`.
4. No celular dela, salve o número do chip como **"Remédios 💊"**.
5. Na área do cuidador → OpenBot, toque em **Enviar aviso de teste**. Em até 1 minuto chega no WhatsApp dela. Peça para ela responder "tomei".

Chaves e senhas são geradas na própria VPS (`openssl rand`) e ficam em `/etc/*.env` com permissão 640. Nunca passam pelo chat.

## Dia a dia

```bash
journalctl -u ponte-remedios -f
```
```bash
journalctl -u evolution-remedios -f
```
```bash
sudo systemctl restart ponte-remedios evolution-remedios
```

- **WhatsApp desconectou** (o chip saiu dos aparelhos conectados): rode `sudo ./criar-instancia.sh` de novo e leia o QR.
- **Trocar a chave do app:** gere outra na área do cuidador, troque em `/etc/ponte-remedios.env` e reinicie a ponte.
- **Mudar quais lembretes vão por WhatsApp:** `WHATSAPP_AVISOS` em `/etc/ponte-remedios.env`. O padrão é `1,3,6,9,12`.
