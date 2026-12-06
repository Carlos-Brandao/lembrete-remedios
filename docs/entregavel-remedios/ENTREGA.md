# Entrega · App Remédios (telas v2: blocos, pet e cuidador)

> **Como usar:** abra o Claude Code na raiz do repositório do app (a pasta que tem `web/`).
> Copie esta pasta `entregavel-remedios/` para dentro do repo, em `docs/entregavel-remedios/`, e diga:
> "Implemente `docs/entregavel-remedios/ENTREGA.md` inteiro, as Fases 1 e 2 juntas, seguindo a ordem da seção 'Ordem de trabalho'."
>
> **Ordem de trabalho (as duas fases na mesma entrega):**
> 1. Ler o schema atual do Supabase e a `api.ts`, e escrever o `PLANO-FASE2.md`.
> 2. **Parar e pedir aprovação do Carlos para o plano.** É a única parada.
> 3. Enquanto espera, implementar a Fase 1 (telas 01 a 08), que não depende do banco novo.
> 4. Com o plano aprovado: aplicar a migração, adicionar as funções novas na `api.ts` e fazer as telas 10 a 14; depois a insistência (seção 3b) e o OpenBot no iPhone dela (seção 4b, telas 15 e 16).
> 5. Rodar os critérios de aceite das duas fases e entregar tudo junto, num branch só (`telas-v2`), com um commit por etapa.
>
> As imagens em `telas/` são a referência visual. Abra cada uma antes de codar a tela correspondente.
> Este documento substitui as seções de tela do `PROMPT-TELAS.md`. As regras técnicas daquele arquivo continuam valendo.

---

> **Animações:** siga `MOTION.md` (telas 01b, 09 e o storyboard). Fora dele, nada anima.

## 0. Regras que continuam valendo

- Stack: Vite + React + TypeScript, CSS puro ou CSS Modules, sem biblioteca de UI.
- **Fase 1:** não mude `web/src/lib/api.ts`, `web/src/lib/push.ts`, `web/public/sw.js` nem a lógica de recarga do `App.tsx` (ao abrir, ao voltar ao app e a cada 60 s).
- **Fase 2:** mexe no banco e na `api.ts`. **Pare e mostre o plano de migração antes de aplicar qualquer coisa no Supabase.**
- Textos em português do Brasil, curtos. Na tela dela, nada de "dose", "status" ou "pendente".
- `npm run build` sem erros. Testar com 390 px de largura, no Safari do iPhone e como app instalado.

## 1. Para quem é

- **A senhora (mãe do Carlos):** usa só as telas 01 a 08. Tem dificuldade de lembrar e toma **17 doses por dia, em 6 blocos**. Precisa de letra grande, botões enormes, uma coluna só e nada escondido.
- **O cuidador (Carlos):** usa as telas 10 a 14 para cadastrar remédios e montar os blocos. Pode ter letra menor.

## 2. Identidade visual

### Cores (crie como variáveis CSS em `:root`)

| Token | Valor | Uso |
|---|---|---|
| `--fundo` | `#FBF1E6` | fundo de todas as telas |
| `--cartao` | `#FFFFFF` | cartões |
| `--tinta` | `#2B1D16` | texto principal (contraste ≈ 15:1) |
| `--tinta-suave` | `#6B5A4E` | texto secundário (≥ 6:1) |
| `--acento` | `#B4432B` | botão principal, selo AGORA, borda do bloco atual, links |
| `--acento-suave` | `#FFE4D1` | faixas, dicas, fundo do logo |
| `--linha` | `#E8D3C0` | bordas e divisórias |
| `--ok` | `#2F7A3A` | ✓ Tomado |
| `--nao` | `#9A2A1E` | ✗ Não tomou, excluir |
| `--fundo-agora` | `#FFF7F0` | fundo do cartão do bloco atual |

**Nunca use só a cor para passar informação.** Sempre junte ícone e texto (✓ Tomado, ✗ Não tomou, 🕒 Mais tarde).

### Cores e ícones dos blocos (ícones da biblioteca `lucide-react`)

| Bloco | Ícone | Fundo da bolinha | Cor do ícone |
|---|---|---|---|
| Em jejum | `sunrise` | `#FFE7B8` | `#A35A00` |
| Café da manhã | `coffee` | `#F6DCC8` | `#8A4B22` |
| Almoço | `sun` | `#FFD9C4` | `#B4432B` |
| Tarde | `cloud-sun` | `#DDEBDD` | `#2F6B3A` |
| Jantar | `sunset` | `#F8D6DE` | `#9A3554` |
| Dormir | `moon` | `#E3E0F5` | `#4B3F8F` |

Na Fase 1, escolha o ícone pelo nome do horário (normalize acentos e caixa). Nome desconhecido usa `pill` com as cores de `--acento-suave` e `--acento`. Na Fase 2, o ícone passa a vir do banco.

### Tipografia

- Fonte: **Atkinson Hyperlegible** (Google Fonts, pesos 400 e 700), feita para quem enxerga pouco. Use `font-display: swap`.
- **Tela dela:** saudação 36/700, nome do bloco atual 30/700, nome do remédio 24 a 26/700, texto 22 a 24, nada abaixo de 21 px.
- **Tela do cuidador:** títulos 26 a 28/700, texto 17 a 19, auxiliares 14 a 16.

### Formas

- Cartões com raio de 22 a 26 px e borda de 2 px `--linha`.
- O bloco atual tem borda de 4 px `--acento` e sombra `0 6px 18px #B4432B33`.
- Botões da tela dela: **72 px de altura**, raio de 20, largura total, ícone com 26 px e texto 24/700.
- Botões do cuidador: 56 px de altura.
- Botão principal: fundo `--acento` e texto branco. Botão secundário: fundo branco, borda de 3 px `--acento` e texto `--acento`.

### Marca (pasta `marca/`)

- `logo-pet.svg`: logo em traço fino (fineline) do pet. **É a peça central do topo da tela Hoje**: círculo de 132 px com fundo `--acento-suave` e borda de 3 px `#F0C4A6`, logo com cerca de 112 px dentro.
- `apple-touch-icon.png` (180), `icon-192.png` e `icon-512.png`: copie para `web/public/`. Na Fase 1, **só atualize os caminhos dos ícones** no `manifest.webmanifest` e no `<link rel="apple-touch-icon">` do `index.html`. É a única mudança permitida no manifest, e o nome do app continua "Remédios".

## 3. Fase 1: telas dela (só front, usando a API que já existe)

Os blocos são os **horários** que já existem (`horario_id` e `horario`). Agrupe o resultado de `api.hoje(token)` por `horario_id` e ordene por `hora`.

### Derivações (funções puras em `web/src/lib/dia.ts`, com teste se o repo tiver testes)

- **Bloco concluído:** todas as doses estão `tomada`.
- **Bloco atual (AGORA):** o primeiro bloco, por hora, com dose faltando e cuja `hora` já passou. Se nenhum passou, é o próximo bloco com dose faltando.
- **Progresso:** "Tomou X de Y", em que Y é o total de doses do dia, e "Faltam Z".
- **Estado de cada dose no resumo:**
  - `tomada` → ✓ Tomou.
  - `esquecida`, ou `pendente` de um bloco que **não é o atual** e cuja hora já passou → ✗ Não tomou.
  - O resto → 🕒 Mais tarde.

### 01 · Hoje em blocos (`telas/01-hoje-blocos.png`)

De cima para baixo:

1. **Faixa de configuração**: a mesma lógica de antes (instalar, ativar avisos ou bloqueado), já no visual novo (ver tela 04).
2. **Topo centralizado:** logo do pet, saudação e data por extenso ("Sábado, 6 de dezembro").
3. **Cartão de progresso:** "Tomou 3 de 17" / "Faltam 14" e uma barra dividida em **um segmento por bloco**. Cada segmento é verde se o bloco foi concluído, terracota se é o atual e `--linha` se ainda não chegou.
4. **Lista de blocos em ordem:**
   - **Bloco atual (aberto):** selo "⏰ AGORA", bolinha do bloco com 60 px, nome em 30/700, linha "8:00 h · 5 remédios", lista com o nome de cada remédio que falta (ponto terracota antes, 24/700). Depois vêm os botões:
     - **"Tomei todos (N)"**: chama `api.tomeiHorario(token, horario_id)`. É otimista: o bloco vira concluído na hora e, se a chamada falhar, volta ao estado anterior com a mensagem "Não deu certo. Tente de novo."
     - **"Escolher quais tomei"**: abre a tela 02.
     - Se houver remédio `adiada`, mostre o selo "adiado" ao lado do nome.
   - **Outros blocos (uma linha cada):** bolinha de 52 px, nome em 26/700 e "12:00 h · 4 remédios". À direita, "✓ Tomado" em verde se estiver concluído, senão uma seta ›. **Tocar abre a tela 02 daquele bloco.**
5. **Botão "Ver o dia todo"** (secundário, ícone `table-2`): abre a tela 03.

**Toque duplo:** enquanto uma chamada está em andamento, os botões ficam desabilitados.

### 02 · Escolher quais tomei (`telas/02-escolher-quais-tomei.png`)

- Botão "‹ Voltar" no topo, depois bolinha, nome e hora do bloco.
- Dica com fundo `--acento-suave`: "Toque no remédio que você NÃO tomou para desmarcar."
- Uma linha por dose **que ainda falta**, toda clicável:
  - Caixa de 44 px.
  - **Começa marcada**, com borda de 3 px verde e ✓ branco em fundo verde.
  - Desmarcada: fundo `#F4E9DF`, nome em `--tinta-suave` e o texto "Não tomei" em `--nao`.
  - Mostra o nome (26/700) e, embaixo, a dose e a instrução.
  - Se `pode_adiar`, um link pequeno "Tomar depois" em cada linha chama `api.tomarDepois` e mostra por 4 s a mensagem "Certo, vai junto com o {retorno}".
- Doses já tomadas aparecem no fim com "✓ Tomado", sem caixa.
- Botão **"Confirmar: tomei X de N"**: chama `api.tomei(token, dose_id)` para cada dose marcada (em paralelo, com `Promise.allSettled`) e volta para a tela Hoje. Se alguma chamada falhar, avise quais e mantenha a tela aberta. Com 0 marcadas, o botão vira "Voltar sem marcar".
- Navegação **sem router**: use um estado em `App.tsx`, `{ tela: "hoje" | "bloco" | "resumo", horarioId? }`. O "Voltar" do iOS não existe no app instalado, por isso o botão "Voltar" precisa estar sempre visível.

### 03 · Resumo do dia (`telas/03-resumo-do-dia.png`)

- Botão "‹ Hoje", título "O dia todo" e legenda com os 3 estados.
- Uma tabela num cartão só, **agrupada por bloco**:
  - **Cabeçalho do grupo:** fundo da cor do bloco, ícone, "Café da manhã · 8:00" e contagem "4/5". A contagem fica verde se completo, `--nao` se falta algo de bloco que já passou e `--tinta-suave` com "–/N" para blocos futuros.
  - **Linha:** nome do remédio (22) e o ícone do estado com 28 px. Em "Não tomou", o nome fica em negrito `--nao`.
- Só leitura, sem botões.

### 04 a 08 · Estados

- **04 Faixa instalar:** mesmo conteúdo de antes, no visual novo.
- **05 Sem link**, **06 Carregando**, **07 Sem internet** (com o botão "Tentar agora") e **08 Nenhum remédio:** ícone grande (64 px), frase centralizada em 30/700 e conteúdo centralizado na tela.
- Na tela 08 o texto é "Hoje não tem remédio." (sem emoji, porque o ícone já faz o papel).

### Componentes sugeridos

`TelaHoje`, `TopoPet`, `CartaoProgresso`, `BlocoAgora`, `BlocoLinha`, `TelaEscolher`, `LinhaMarcar`, `TelaResumo`, `FaixaConfiguracao`, `Botao` (variantes `principal` e `secundario`), `BolinhaBloco`, `Estado` (telas 05 a 08).

### Critérios de aceite da Fase 1

- [ ] Com 17 doses em 6 blocos, a tela Hoje cabe em cerca de 1,5 rolagem no iPhone (o bloco atual aberto e os outros fechados).
- [ ] "Tomei todos" marca o bloco inteiro na hora e desfaz a marcação se a chamada falhar.
- [ ] Na tela 02, desmarcar 1 de 5 e confirmar marca só as 4 doses certas.
- [ ] O resumo bate com o banco depois de recarregar.
- [ ] Nenhum texto da tela dela fica abaixo de 21 px. Os botões têm pelo menos 72 px.
- [ ] Respeita `env(safe-area-inset-*)`. O ícone novo aparece ao adicionar o app à Tela de Início.
- [ ] `npm run build` passa.

## 3b. Insistência e passagem automática para o próximo bloco (regra do Carlos)

Quem confere é o **servidor do app** (Supabase), não o celular. Uma tarefa agendada (`pg_cron`) roda **a cada 5 minutos** e, para cada bloco de hoje cujo horário já chegou:

1. **Dose faltando e menos de 1 h desde o horário do bloco:** manda um lembrete.
   - Primeiro aviso na hora do bloco. Depois, um a cada 5 min, no máximo 12 avisos.
   - Canal: **chat do OpenBot no iPhone dela** (seção 4b). Se o OpenBot não responder (Mac desligado), usa o **push do app**.
   - Texto curto e igual em todos: "☕ Ainda falta o Café da manhã: 5 remédios. Já tomou?"
2. **Ela marcou** (no app, no chat ou em "Tomei todos"): os avisos desse bloco **param na hora**.
3. **Passou 1 h e ainda falta remédio:** as doses que faltam **passam para o próximo bloco do dia**, do mesmo jeito que o `tomarDepois` faz hoje. Elas aparecem lá com o selo "adiado do Café".
   - **Exceções (o Carlos ainda vai confirmar):**
     - Remédio com `pode_adiar = false` **não passa**: vira "Não tomou" (`esquecida`).
     - Último bloco do dia (Dormir): o que falta vira "Não tomou".
     - Se o mesmo remédio **já está** no próximo bloco (ex.: Metformina no Almoço e no Jantar), **não passa**. Vira "Não tomou", para ela não tomar duas de uma vez.
     - Dose que já foi passada uma vez **não passa de novo**: vira "Não tomou".
   - Se o próximo bloco começa antes de completar 1 h, a passagem acontece no horário do próximo bloco.
4. **Na tela 01**, o bloco atual mostra a faixa: "🔔 Vou lembrar de 5 em 5 minutos. Às 9:00, o que faltar passa para o Almoço."
5. Tudo idempotente: rodar a tarefa duas vezes no mesmo minuto não duplica aviso nem passagem. Guarde `avisos_enviados` e `ultimo_aviso_em` por bloco e dia.

**Critérios de aceite**
- [ ] Bloco às 8:00 sem marcar → avisos às 8:00, 8:05 … 8:55 (12), e nenhum depois.
- [ ] Marcar às 8:12 → nenhum aviso a partir de 8:15.
- [ ] Às 9:00, as doses que faltam aparecem no Almoço com "adiado", exceto as exceções do item 3.
- [ ] Com o Mac desligado, os avisos chegam por push.

## 4. Fase 2: área do cuidador (banco, API e telas 10 a 14)

> **Antes de codar** (é o passo 1 da ordem de trabalho): leia o schema atual do Supabase (tabelas de remédio, horário e dose, e as funções RPC usadas por `api.ts`). Escreva em `docs/entregavel-remedios/PLANO-FASE2.md` o que muda no banco e **espere o Carlos aprovar**. Faça a Fase 1 enquanto espera.
>
> A migração **não pode quebrar** `api.hoje`, `api.tomei`, `api.tomeiHorario` e `api.tomarDepois`, que a Fase 1 usa. Se precisar mudar alguma delas, diga isso no plano.

### O que o banco precisa suportar

1. **Login do cuidador** com Supabase Auth (e-mail com link mágico). A senhora continua entrando **só pelo token do link**, sem login.
2. **Blocos (horários):** criar, editar (nome, hora, ícone) e excluir. Excluir só é permitido se não houver remédio ativo no bloco. Senão, aparece a mensagem "Tire os remédios deste bloco antes".
3. **Remédios:**
   - Campos: nome como está na caixa, quantidade, forma (`comprimido` | `cápsula` | `gotas` | `ml`), instrução (opcional), `pode_adiar` e `ativo`.
   - Relação **N:N com os blocos**: um remédio pode estar em vários blocos, como a Metformina no Almoço e no Jantar.
4. **Regras de negócio (o Carlos ainda vai confirmar; implemente assim, mas deixe isolado e fácil de trocar):**
   - **Excluir** remédio = exclusão lógica (`excluido_em`). Ele some dos blocos a partir de hoje e **o histórico de doses continua**.
   - **Em uso desligado** (`ativo = false`) = pausa. Some da tela dela, mas o cadastro fica.
   - **Editar** dose, blocos ou instrução vale a partir da **próxima** dose. Não altera as doses já marcadas hoje. Doses `pendente` de hoje, de blocos que ainda não chegaram, são refeitas.
5. **RLS:** o cuidador só vê e edita os dados da pessoa dele. O token dela só lê e marca as doses dela.

### Funções novas sugeridas em `api.ts` (sem mudar as existentes)

`listarBlocos`, `salvarBloco`, `excluirBloco`, `listarRemedios`, `salvarRemedio` (cria ou edita, com a lista de `horario_id`), `pausarRemedio`, `excluirRemedio`. Os nomes e as assinaturas finais saem do plano aprovado.

### Telas do cuidador

Rota separada (`/cuidador`), com tela de login. Abas **Blocos | Remédios** no topo.

- **10 · Blocos:** cabeçalho com o logo do pet, "Blocos de remédio" e "6 blocos · 17 doses por dia". Um cartão por bloco com bolinha, nome, "8:00 h · 5 remédios", botão "Editar" e etiquetas com os remédios. Botão "Novo bloco".
- **11 · Editar bloco:** nome, horário (`<input type="time">`), ícone (6 bolinhas, a escolhida com borda `--acento`) e a lista de remédios com caixas de marcar. Quem já está em outro bloco mostra "já está em: Almoço, Jantar". Botão "Salvar bloco".
- **12 · Remédios:** busca, botão "Novo remédio" e lista. Cada linha mostra nome, dose, instrução, etiquetas coloridas dos blocos e a seta ›.
- **13 · Editar remédio** (o "Novo remédio" usa a mesma tela, vazia e sem Excluir): nome (com a dica "Ela vai ler este nome na tela."), quantidade e forma, instrução, blocos (etiquetas marcáveis, várias), chave "Pode Tomar depois", chave "Em uso", e os botões "Salvar" e "Excluir remédio".
- **14 · Excluir:** painel de confirmação com fundo escurecido. Título "Excluir {nome}?", texto "Sai do {blocos} a partir de hoje. O que ela já tomou continua no histórico." e a sugestão "Se for só uma pausa, desligue 'Em uso'". Botões "Excluir" (`--nao`) e "Cancelar".

### Critérios de aceite da Fase 2

- [ ] Plano de migração aprovado antes de rodar.
- [ ] Criar um remédio no Almoço e no Jantar faz ele aparecer nos dois blocos da tela dela no dia seguinte, e hoje nos blocos que ainda não passaram.
- [ ] Pausar some da tela dela. Religar volta.
- [ ] Excluir mantém o histórico de ontem no banco.
- [ ] O token dela não consegue chamar nenhuma função de cadastro (testar).

## 4b. OpenBot no iPhone dela: lembretes e respostas pelo chat (telas 15 e 16)

O [OpenBot](https://openbot.run) roda agentes **num computador** (o Mac do Carlos). O app de iPhone é **só o controle remoto**: conecta ao Mac e recebe as notificações dele. Ele não acessa outros apps do celular. Documentação: `github.com/nightly-labs/openbot` (veja `docs/webhooks.md`).

**Como fica:**
- No Mac do Carlos roda o agente **"Remédios da mãe"**.
- No iPhone dela fica o app OpenBot, **conectado a esse Mac** (convite pelo link `openbot://`) e com o chat desse agente aberto.
- O app de remédios dispara os lembretes (seção 3b) pelo **webhook da rotina** do agente, e o agente manda a mensagem no chat dela, que vira notificação no iPhone.
- Ela responde **"tomei"** (ou "tomei a vitamina", "não tomei o AAS"), e o agente marca no app pela API.

### O que construir

1. **Chave de acesso do agente** (`rmd_live_…`):
   - Salva como hash, pode ser revogada.
   - Acesso apenas aos dados dela.
   - Permissões checadas no servidor: ver o dia, marcar tomado, mudar cadastro (este desligado).
2. **Endpoints** (Edge Functions, autenticadas pela chave):
   - `GET /dia`.
   - `POST /tomei` recebe `{remedio, bloco?}`, com nome aproximado. Se houver ambiguidade, devolve os candidatos para o agente perguntar.
   - `POST /tomei-bloco`.
   - `POST /nao-tomei`.
   - Toda marcação pelo agente grava `origem = 'openbot'`.
3. **Webhook de saída:** a tarefa da seção 3b faz `POST` na URL da rotina com `{evento, bloco, faltam:[…], texto}`.
   - Eventos: `lembrete`, `passou_para_proximo` ("Os remédios do café passaram para o Almoço") e `teste`.
   - Se o POST falhar ou não responder em 10 s, usa o push do app e registra "OpenBot fora do ar".
4. **Skill `remedios`** (pasta `openbot-skill/remedios/`, com download na tela 15):
   - `SKILL.md` em português. Orienta o agente a:
     - repassar o `texto` do webhook **sem enfeitar**;
     - entender "tomei" como o **bloco atual inteiro**;
     - confirmar sempre o que marcou ("Pronto, marquei os 5 do café ✓");
     - perguntar quando estiver em dúvida;
     - **nunca** dar conselho médico ou dizer para tomar remédio fora do cadastro.
   - Script cliente da API, com a chave lida de `REMEDIOS_API_KEY`.
   - `assets/icon.png` = `marca/apple-touch-icon.png`.
5. **Telas do cuidador:**
   - **15 · Conectar:** 4 passos.
     1. Instalar o OpenBot no Mac.
     2. Instalar a skill e colar a chave.
     3. Criar a rotina com webhook e colar a URL.
     4. No iPhone dela: instalar o OpenBot pela App Store e abrir o convite.
     - O botão "Testar" manda um lembrete de teste para o chat dela.
   - **16 · Conectado:**
     - Status com a hora do último contato.
     - Regra de insistência mostrada em texto: "de 5 em 5 min, até 1 h, depois passa para o próximo bloco".
     - Permissões, exemplo de conversa, atividade, e os botões "Enviar teste" e "Desconectar".
   - **17 · Referência:** como ela vê o chat no iPhone (avisos de 5 em 5 min e a resposta "tomei"). Não é tela para implementar.

### Limites que a tela 16 precisa deixar claros

- O lembrete pelo chat **só sai com o Mac ligado e o OpenBot aberto**. Fora disso, o push do app cobre (seção 3b).
- Ela não precisa entender o OpenBot: o chat dela tem **um agente só**, fixo.

### Critérios de aceite

- [ ] Um lembrete de teste chega como notificação no iPhone dela, pelo app OpenBot.
- [ ] Responder "tomei" no chat marca o bloco atual, e a tela do app atualiza em até 60 s.
- [ ] "tomei a vitamina" marca só a Vitamina D. Um nome ambíguo faz o agente perguntar.
- [ ] Com o Mac desligado, os avisos caem no push.
- [ ] Uma chave revogada recebe 401.

## 5. Fora do escopo

WhatsApp. Estoque, histórico de vários dias, gráficos, vários pacientes.

## 6. Arquivos desta pasta

```
ENTREGA.md                      este documento
MOTION.md                       animações das ações dela (bloco concluído, parabéns, erros)
telas/01-hoje-blocos.png        … 08 (tela dela), 10 a 14 (cuidador), 15 e 16 (OpenBot), 17 (referência do chat dela)
marca/openbot-icon.svg          ícone oficial do OpenBot (lilás #D6ADF2), só para a tela de integração
marca/logo-pet.svg              logo fineline
marca/apple-touch-icon.png      180×180
marca/icon-192.png, icon-512.png
```

Fonte do design: `~/Documents/remedios-app.pen` (pen.dev).
