# Lembrete de Remédios

App web simples (PWA) para **lembrar a hora do remédio**, feito para usar no iPhone, com:
- botões **Tomei**, **Tomar depois** (vai para o próximo horário do mesmo dia) e **Tomei todos**;
- aviso por notificação na hora, repetido a cada 10 minutos (até 4 vezes) enquanto não confirmar;
- o que ficou pendente vira "esquecida" no dia seguinte, e **nunca passa para o outro dia** (evita dose dobrada);
- fase 2: WhatsApp para ela (no 2º aviso) e para o cuidador (1h sem confirmar). Os pontos de entrada já estão no código.

```
supabase/migrations/   esquema, regras e funções (testado em Postgres 16)
supabase/functions/    "avisar": Edge Function chamada pelo cron, manda Web Push
supabase/cron.sql      agenda o cron (rodar à mão, segredos no Vault)
supabase/seed-mae.sql  rotina da mãe: AJUSTE horários e dias antes de rodar
web/                   app React (esqueleto funcional, sem visual)
docs/PROMPT-TELAS.md   instruções para outra IA fazer as telas
```

## Como funciona a segurança

- A mãe **não faz login**. O celular dela guarda um token secreto que vem no link `https://SEU-DOMINIO/?k=<token>`.
- Ela (anon) **não lê nenhuma tabela**. Só chama as funções `hoje`, `tomei`, `tomei_horario`, `tomar_depois` e `salvar_push`, e todas conferem o token.
- Você (authenticated) edita tudo pelo painel do Supabase. **Desligue o cadastro aberto** em Authentication → Sign In / Providers, para ninguém mais virar "authenticated".
- O cron chama a função com o cabeçalho `x-cron-secret`. Os segredos ficam no Vault e nos secrets das funções, **nunca em arquivo**.

## Montar (uma vez)

1. **Supabase:** crie um projeto e rode o arquivo `supabase/migrations/…_inicial.sql`. Pode ser pelo SQL Editor ou com `npx supabase db push`.
2. **Chaves VAPID** (para o push):
   ```bash
   npx web-push generate-vapid-keys
   ```
3. **Secrets da função** (no painel, em Edge Functions → Secrets, ou pela CLI):
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (ex.: `mailto:seu@email`), `CRON_SECRET` (uma senha longa qualquer).
4. **Publicar a função:**
   ```bash
   npx supabase functions deploy avisar --no-verify-jwt
   ```
5. **Cron:** abra o `supabase/cron.sql`, troque os `<...>` **no editor**, sem salvar no arquivo, e rode.
6. **Rotina:** ajuste o `supabase/seed-mae.sql` e rode. Ele mostra o link com o token da mãe.
7. **Web:** copie `web/.env.example` para `web/.env.local` e preencha. Depois publique na Vercel, com root `web/` e as mesmas variáveis. É preciso **HTTPS** para o push funcionar.
8. **No iPhone dela:**
   - Abra o link com `?k=` **no Safari** e toque em Compartilhar → **Adicionar à Tela de Início**.
   - Abra pelo ícone e toque em **Ativar avisos**.
   - Em Ajustes → Notificações → Remédios, ative **Sons** e **Avisos Urgentes**, se aparecer, e libere o app nos modos Foco.

> Reserva: crie também alarmes no app **Relógio** dela nos mesmos horários. É o único aviso que toca no modo silencioso.

## Desenvolver

```bash
cd web && npm install && npm run dev
```

Para testar a função localmente: `npx supabase functions serve avisar`.

## Próximos passos

- [ ] Telas (ver `docs/PROMPT-TELAS.md`)
- [ ] Tela do cuidador com login, para cadastrar remédios sem SQL
- [ ] WhatsApp Cloud API em `avisarWhatsApp()`
