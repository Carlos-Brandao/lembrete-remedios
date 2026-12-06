# Plano da Fase 2 · mudanças no banco (para o Carlos aprovar)

> Nada disto foi aplicado ainda. Tudo vira **uma migração nova** (`supabase/migrations/20261207000000_fase2.sql`),
> sem editar a migração inicial. Testo num Postgres 16 local antes de entregar.

## 1. O que existe hoje (lido da migração inicial e da `api.ts`)

| Tabela | Uso |
|---|---|
| `pacientes` | a senhora; `token` do link; `fuso` |
| `horarios` | os blocos: `nome`, `hora` |
| `remedios` | **um** `horario_id` por remédio; `dose` (texto), `instrucao`, `dias_semana`, `inicio`, `fim`, `pode_adiar`, `ativo` |
| `doses` | uma linha por remédio, dia e bloco; `status` pendente/tomada/esquecida; `horario_original_id` × `horario_id` (adiada) |
| `inscricoes_push` | push do iPhone |

Funções que a tela dela usa (anon, conferem o token): `hoje`, `tomei`, `tomei_horario`, `tomar_depois`, `salvar_push`.
Cron: `avisos_pendentes` (avisa por **dose**, de 10 em 10 min, até 4 vezes).
RLS hoje: qualquer `authenticated` vê tudo (`using (true)`).

## 2. O que muda

### 2.1 Cuidador dono dos dados (RLS de verdade)
- **Nova tabela `cuidadores (user_id → auth.users, paciente_id)`**: liga o login do Carlos à mãe.
- Todas as políticas `using (true)` são trocadas por "o paciente da linha é de um cuidador com `user_id = auth.uid()`".
- Login com **link mágico** (Supabase Auth). O cadastro aberto fica desligado no painel. O vínculo é criado uma vez à mão (SQL no README).

### 2.2 Blocos (`horarios`)
- Novas colunas `icone` (`sunrise`, `coffee`, `sun`, `cloud-sun`, `sunset`, `moon` ou `pill`) e `excluido_em`.
- **Excluir = exclusão lógica**, porque as doses antigas apontam para o bloco e o histórico precisa continuar. Só é permitido sem remédio ativo no bloco; senão, aparece "Tire os remédios deste bloco antes".
- Migração dos dados: o ícone de cada bloco é escolhido pelo nome (mesma regra da Fase 1).

### 2.3 Remédios
- **N:N com blocos:** nova tabela `remedio_horarios (remedio_id, horario_id)`. Os dados de `remedios.horario_id` são copiados para lá, e a coluna sai.
- Novas colunas: `quantidade` (número), `forma` (`comprimido`, `cápsula`, `gotas`, `ml`) e `excluido_em`.
- A coluna `dose` (texto) **continua**, montada a partir de quantidade + forma ("1 comprimido"). Assim `hoje()` não muda. Nos remédios antigos ("1 sachê diluído", "trocar o adesivo"), `quantidade`/`forma` ficam vazios e o texto antigo continua valendo até a primeira edição.
- `dias_semana`, `inicio` e `fim` **continuam** (ver pergunta A).

### 2.4 Regras do cuidador (isoladas numa função só, `aplicar_mudanca_remedio`, fácil de trocar)
1. **Excluir** → `excluido_em = now()`. Doses **pendentes de hoje em blocos que ainda não chegaram** são apagadas. Tomadas e esquecidas ficam (histórico).
2. **"Em uso" desligado** → `ativo = false`, com o mesmo efeito nas pendentes de hoje. Religar recria as doses de hoje **só nos blocos que ainda não chegaram**.
3. **Editar** (nome, dose, blocos, instrução) → apaga as pendentes de hoje em blocos que ainda não chegaram e recria com o cadastro novo. Não mexe no que já foi marcado nem nos blocos que já passaram.

Para isso funcionar, a geração das doses do dia passa a acontecer **uma vez por dia** (nova tabela `dias_gerados`). Hoje, `hoje()` recria a qualquer momento tudo o que falta, o que desfaria uma pausa ou uma exclusão.

### 2.5 Insistência por bloco (seção 3b), substitui o aviso por dose
- Nova tabela `avisos_bloco (paciente_id, dia, horario_id, avisos_enviados, ultimo_aviso_em, passado_em, canal)`, com chave única por paciente, dia e bloco. Isso garante a idempotência.
- `avisos_pendentes` é reescrita. A cada 5 min, para cada bloco de hoje cujo horário chegou e que tem dose faltando:
  - **Antes do prazo:** prazo = o menor entre hora + 1 h e a hora do próximo bloco. Manda aviso se já for a vez do aviso n (hora + 5 min × n), até 12.
  - **No prazo:** passa as doses que faltam para o próximo bloco. As exceções viram `esquecida`: `pode_adiar = false`, último bloco do dia, mesmo remédio já no próximo bloco, e dose já passada uma vez.
  - Devolve para a Edge Function: lembretes (texto pronto "☕ Ainda falta o Café da manhã: 5 remédios. Já tomou?") e passagens ("Os remédios do café passaram para o Almoço").
- Ela marcou → não há mais dose faltando → o bloco sai da lista. **Os avisos param sozinhos.**
- As colunas de aviso por dose (`doses.avisos` etc.) ficam sem uso. Não apago para não editar a migração já aplicada. **O WhatsApp sai** (fora do escopo).

### 2.6 OpenBot (seção 4b)
- `chaves_agente (id, paciente_id, prefixo, hash sha-256, permissoes jsonb, criada_em, revogada_em, ultimo_uso_em)`. A chave `rmd_live_…` aparece **uma vez** na tela 15. O banco só guarda o hash.
- `integracao_openbot (paciente_id, webhook_url, ultimo_contato_em, ultimo_erro_em, ultimo_erro)`.
- `doses.origem` (`app`, `openbot` ou `cuidador`) e `doses.marcada_em`.
- Edge Function `agente` com `GET /dia`, `POST /tomei`, `POST /tomei-bloco` e `POST /nao-tomei`. Autentica pela chave, que é conferida no banco por função própria, e devolve 401 se a chave for revogada. O nome aproximado é resolvido com `unaccent` + semelhança. Se der empate, devolve os candidatos.
- A Edge Function `avisar` tenta o webhook (timeout de 10 s) e, se falhar, usa o push e registra "OpenBot fora do ar".

### 2.7 Mudança nas 4 funções da tela dela
- `hoje` ganha **um campo novo no fim**, `adiado_de` (nome do bloco de origem), para o selo "adiado do Café". Os campos atuais não mudam. Em Postgres isso exige `drop` + `create` da função, que é feito dentro da mesma migração, então não há janela quebrada.
- `tomei`, `tomei_horario` e `tomar_depois`: **mesma assinatura e mesmo retorno**. Só passam a gravar `origem = 'app'`. O `tomar_depois` passa a respeitar a regra "mesmo remédio já no próximo bloco", e nesse caso recusa com uma mensagem.

### 2.8 Funções novas do cuidador (só `authenticated` + dono; o token dela recebe "permissão negada")
`listar_blocos`, `salvar_bloco`, `excluir_bloco`, `listar_remedios`, `salvar_remedio` (cria ou edita, recebe a lista de `horario_id`), `pausar_remedio`, `excluir_remedio`, `criar_chave_agente`, `revogar_chave_agente`, `salvar_openbot`.
Em `api.ts`: `api.cuidador.*`. As funções atuais não mudam.

## 3. Perguntas antes de aplicar

- **A. Remédio semanal.** A tela 13 não tem dias da semana, mas a rotina real tem Addera D3 (1×/semana), adesivo (2×) e Vagifem (2×). **Proposta:** acrescentar na tela 13 uma linha "Dias: Todo dia / escolher" com 7 bolinhas (D S T Q Q S S). Sem isso, esses três só podem ser cadastrados por SQL.
- **B. "Não tomei" pelo chat** vira `esquecida` na hora, sem passar para o próximo bloco. Ok?
- **C. OpenBot. Risco real, preciso que você confirme antes de eu construir:**
  1. Não achei documentação pública de **webhook de rotina** do OpenBot. O que encontrei fala de uma API **local** (loopback) no Mac. Se o webhook só existir dentro do Mac, o Supabase (na internet) **não alcança** o Mac da sua casa sem um túnel (Tailscale Funnel, Cloudflare Tunnel etc.).
  2. A documentação deles diz que os agentes rodam **com acesso total ao Mac, sem pedir confirmação**. O agente vai guardar a chave dos remédios.

  **Proposta:** eu construo o lado do app (chave, endpoints, webhook com fallback, skill e telas 15/16) de forma genérica: POST JSON para uma URL. Você confirma no seu Mac qual é a URL da rotina e se ela é acessível de fora. Se não for, o push continua cobrindo, como já diz a seção 3b.
- **D. Excluir bloco** usa exclusão lógica (ver 2.2), e não apagar de verdade. Ok?

## 4. Regras que você pediu para conferir

| Regra | Como ficou |
|---|---|
| Excluir mantém o histórico | `excluido_em`; tomadas e esquecidas ficam |
| "Em uso" pausa sem apagar | `ativo = false`; o cadastro fica; religar volta nos blocos que não chegaram |
| Editar vale a partir da próxima dose | só as pendentes de hoje em blocos futuros são refeitas |

**Para aprovar, responda:** "aprovado", com as respostas de A a D (ou "pode seguir as propostas").
