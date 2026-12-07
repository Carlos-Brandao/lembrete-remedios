# Lembrete de Remédios

App web simples (PWA) para **lembrar a hora do remédio**, feito para o iPhone da mãe.

- Os remédios ficam em **blocos** (Café da manhã, Almoço, Antes de dormir…). Ela marca **Tomei todos**, ou escolhe quais tomou, ou **Tomar depois**.
- **Insistência:** na hora do bloco chega um aviso, e depois outro **a cada 5 minutos, até 12**. O prazo é 1 hora ou a hora do próximo bloco, o que vier antes.
  Passado o prazo, o que faltou **passa para o próximo bloco**.
- **Exceções da passagem:** o remédio vira "não tomou" (e nunca passa para o outro dia) quando:
  - não pode mudar de horário;
  - não há próximo bloco;
  - já foi adiado uma vez;
  - o mesmo remédio já está no próximo bloco.
- **Cuidador** (`/cuidador`, login por e-mail): cadastra blocos e remédios e liga o OpenBot.
- **OpenBot** (no Mac): cria o alarme no app **Lembretes**, que sincroniza com o iPhone dela.
- **WhatsApp** (na VPS, chip dela): uma Evolution API própria e uma ponte mandam os avisos e marcam quando ela responde "tomei". Veja `vps/README.md`.
  Ela também pode responder "tomei" no chat. Se o OpenBot cair, o app volta a mandar o push sozinho.

```
supabase/migrations/   esquema, regras e funções (inicial + fase2)
supabase/functions/    "avisar" (cron → OpenBot ou push) e "agente" (API do OpenBot)
supabase/cron.sql      agenda o cron (rodar à mão, segredos no Vault)
supabase/seed-mae.sql  rotina da mãe: AJUSTE horários e dias antes de rodar
supabase/tests/        testes de banco em Postgres local (rodar.sh)
web/                   app React: telas dela (/) e do cuidador (/cuidador)
openbot-skill/         skill "remedios" do OpenBot (SKILL.md + remedios.mjs)
vps/                   WhatsApp: Evolution API própria + ponte, com instaladores e systemd
docs/entregavel-remedios/  especificação (ENTREGA.md, MOTION.md, telas, PLANO-FASE2.md)
```

## Como funciona a segurança

- A mãe **entra uma vez com usuário e senha** (ex.: `sheila`; conta criada por você no Auth e ligada em `pacientes.user_id` e `pacientes.usuario`). A função `entrar` troca o usuário pelo e-mail no servidor, sem expor o e-mail. O app pega o token dela com `meu_token()` e guarda no aparelho, então ela não precisa entrar de novo.
  O link antigo `https://SEU-DOMINIO/?k=<token>` continua funcionando.
  Ela **não lê nenhuma tabela**; só chama `hoje`, `tomei`, `tomei_horario`, `tomar_depois` e `salvar_push`, que conferem o token.
- O cuidador (authenticated) só vê o paciente ligado a ele na tabela `cuidadores`. Todas as tabelas têm RLS.
  **Desligue o cadastro aberto** em Authentication → Sign In / Providers. O login do app não cria conta nova (`shouldCreateUser: false`).
- O OpenBot usa uma **chave `rmd_live_…`** gerada na tela OpenBot. O banco guarda só o hash (sha256), e a chave aparece uma vez.
  "Gerar nova chave" revoga a anterior, e uma chave revogada recebe 401.
- O cron chama `avisar` com o cabeçalho `x-cron-secret`. Os segredos ficam no Vault e nos secrets das funções, **nunca em arquivo**.

## Montar (uma vez)

1. **Banco:** rode as migrações em ordem, `…_inicial.sql`, `…_fase2.sql`, `…_login_paciente.sql` e `…_usuario_paciente.sql`, pelo SQL Editor ou com `npx supabase db push`.
   Num banco que já tem a inicial, rode só a fase2: ela converte os dados existentes. As funções `hoje`, `tomei`, `tomei_horario` e `tomar_depois` mantêm a mesma assinatura.
2. **Chaves VAPID** (push):
   ```bash
   npx web-push generate-vapid-keys
   ```
3. **Secrets das funções** (Edge Functions → Secrets): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (ex.: `mailto:seu@email`), `CRON_SECRET`.
4. **Publicar as funções:**
   ```bash
   npx supabase functions deploy avisar --no-verify-jwt
   ```
   ```bash
   npx supabase functions deploy agente --no-verify-jwt
   ```
   ```bash
   npx supabase functions deploy entrar --no-verify-jwt
   ```
5. **Cron:** abra o `supabase/cron.sql`, troque os `<...>` **no editor**, sem salvar no arquivo, e rode. Ele chama `avisar` a cada 5 minutos.
6. **Rotina:** ajuste o `supabase/seed-mae.sql` e rode. Ele mostra o link da mãe e o id da paciente.
7. **Ligar você como cuidador:** entre uma vez em `/cuidador` para criar o login. Isso só funciona se o usuário já existir; senão, convide-se em Authentication → Users → Invite. Depois rode no SQL Editor:
   ```sql
   insert into cuidadores (user_id, paciente_id)
   select u.id, p.id from auth.users u, pacientes p
   where u.email = 'SEU-EMAIL' and p.nome = 'Mãe';
   ```
8. **Web:** copie `web/.env.example` para `web/.env.local` e preencha. Publique na Vercel com root `web/` e as mesmas variáveis. O `vercel.json` já manda `/cuidador` para o app. É preciso **HTTPS** para o push.
9. **Conta dela:** em Authentication → Users → **Add user → Create new user**, com e-mail, senha e **Auto Confirm User** marcado. Depois rode:
   ```sql
   update pacientes set user_id = (select id from auth.users where email = 'EMAIL-DELA'), usuario = 'nome-dela' where nome = 'Mãe';
   ```
10. **No iPhone dela:**
   - Abra o site **no Safari** e toque em Compartilhar → **Adicionar à Tela de Início**.
   - Abra pelo ícone, entre com o usuário e a senha dela (só uma vez) e toque em **Ativar avisos**.
   - Em Ajustes → Notificações → Remédios, ative **Sons** e libere o app nos modos Foco.

## OpenBot (no Mac)

O caminho principal é por **busca**: a skill pergunta à API a cada minuto se há aviso novo. Não precisa de túnel nem de webhook.

1. No Mac, no app **Lembretes**, crie a lista **Remédios** e **compartilhe** pelo iCloud com a conta da mãe.
   No iPhone dela, aceite o convite e deixe as notificações do Lembretes ligadas. O alarme do Lembretes é o que toca alto.
2. Em `/cuidador` → OpenBot, toque em **Gerar chave** e copie a chave e o endereço da API.
3. Baixe a skill (`/openbot-skill-remedios.zip`, o botão na mesma tela) e instale no OpenBot. Defina:
   `REMEDIOS_API_KEY`, `REMEDIOS_API_URL` e, se a lista tiver outro nome, `REMEDIOS_LISTA`.
4. Crie no OpenBot a rotina "Lembrar remédios" a cada 1 minuto, rodando `node remedios.mjs ciclo` (está no `SKILL.md`).
   O WhatsApp não é mais do OpenBot: ele sai da VPS, com chave própria (veja `vps/README.md`).
5. Na primeira vez, o macOS pede para o Node controlar o Lembretes: **permita**.
6. Toque em **Enviar teste** na tela OpenBot. Deve aparecer o lembrete no iPhone dela em até 1 minuto.

**Plano B automático:**
- O OpenBot conta como fora do ar se ficar 10 minutos sem buscar.
- Também vale se um aviso ficar 6 minutos sem ser buscado.
- Nesses dois casos, `avisar` manda o push pelo app.

O webhook, campo opcional na tela, é só para um OpenBot que aceite POST. Se ele falhar, vai o push.

Para refazer o zip da skill depois de mudar `openbot-skill/`:
```bash
rm -f web/public/openbot-skill-remedios.zip && (cd openbot-skill && zip -rX ../web/public/openbot-skill-remedios.zip remedios)
```

## Desenvolver e testar

```bash
cd web && npm install && npm run dev
```
```bash
cd web && npm test && npm run build
```

Testes de banco: é preciso um Postgres 16 **local e descartável**, nunca o Supabase de verdade. Os `ERROR` na saída são as recusas esperadas.
```bash
PGHOST=/caminho/do/socket PGPORT=5432 supabase/tests/rodar.sh
```
