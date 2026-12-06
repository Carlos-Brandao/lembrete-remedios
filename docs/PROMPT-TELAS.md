# Prompt para a IA que vai desenhar as telas

> **Histórico.** As telas já foram feitas a partir de `docs/entregavel-remedios/ENTREGA.md`. Este prompt fica só como registro.

> Copie tudo abaixo da linha e cole na outra IA (v0, Lovable, Bolt, Cursor, Claude etc.),
> junto com a pasta `web/`, ou pelo menos `web/src/App.tsx` e `web/src/lib/`.

---

Você vai fazer as **telas** de um app web (PWA) de lembrete de remédios para **uma senhora usar no iPhone**.
A lógica e o banco **já estão prontos**. O seu trabalho é só a interface.

## Regras que não podem mudar

- Stack: **Vite + React + TypeScript**, sem framework de UI pesado. CSS puro ou CSS Modules. Pode usar Tailwind, se preferir.
- **Não mude** `web/src/lib/api.ts`, `web/src/lib/push.ts`, `web/public/sw.js` nem `web/public/manifest.webmanifest`.
  Use as funções exportadas por eles. O banco é acessado **só** por `api.*`.
- **Não invente** chamada ao banco, login, tabela ou campo novo. Se faltar dado, pergunte.
- Textos em **português do Brasil**, curtos, sem jargão. Nada de "dose", "status" ou "pendente" na tela: use "Tomar", "Tomado ✓" e "Esqueceu".
- **Sem frufru:** sem animação decorativa, gráfico, gamificação, ilustração ou onboarding com vários passos.

## Para quem é

- Uma senhora com **dificuldade de lembrar**. Ela vai usar **só a tela "Hoje"**.
- **Letra grande**: corpo com no mínimo 22px, nome do remédio com 26px ou mais. **Botões enormes**: altura mínima de 64px, largura total.
- **Alto contraste**: texto preto no branco. Não dependa de cor para passar informação, use também ícone e texto (✓, ⏰).
- Uma coluna só, sem menus, abas ou gestos escondidos. Tudo visível rolando a tela para baixo.
- Respeite `env(safe-area-inset-*)` do iPhone. O app abre em tela cheia, sem a barra do Safari.

## Dados disponíveis (`api.hoje(token)` → `Dose[]`)

```ts
type Dose = {
  dose_id: string;
  remedio: string;        // "Voextor 15 mg" (nome da caixa)
  dose: string;           // "1 comprimido"
  instrucao: string | null; // "2 horas depois do café"
  horario_id: string;
  horario: string;        // "Café da manhã"
  hora: string;           // "08:00:00"
  status: "pendente" | "tomada" | "esquecida";
  adiada: boolean;        // veio de um horário anterior ("Tomar depois")
  pode_adiar: boolean;    // mostra ou não o botão "Tomar depois"
};
```

Ações:
- `api.tomei(token, dose_id)`: marca uma dose.
- `api.tomeiHorario(token, horario_id)`: marca todas as que faltam daquele horário.
- `api.tomarDepois(token, dose_id)`: passa a dose para o próximo horário do dia e devolve o nome dele, por exemplo `"Almoço"`. Pode dar erro: "não há outro horário hoje" ou "este remédio não pode ser adiado".
- Push: `instalado()`, `pushSuportado()`, `permissao()`, `ativarAvisos(token)`. A última só pode ser chamada **dentro do clique de um botão**.

## Telas

### 1. Hoje (tela principal)

- **Topo:** "Hoje", com o dia da semana e a data por extenso ("Sábado, 6 de dezembro"). Abaixo, um resumo em uma linha: "Faltam 3 remédios" ou "Tudo tomado hoje ✓".
- **Um cartão por horário**, em ordem:
  - Título com o nome e a hora ("Café da manhã · 8:00").
  - **Destaque para o horário de agora:** o primeiro horário que tem remédio faltando e cuja hora já passou. Use borda grossa e o selo "⏰ AGORA".
  - Horários futuros aparecem normais. Horários concluídos ficam compactos, com "✓ Tomado".
  - Cada remédio vem em uma linha: **nome grande**, dose embaixo e instrução em itálico, se houver.
    - Se `adiada`: selo "adiado".
    - Se `tomada`: "✓ Tomado", sem botões, texto um pouco mais claro mas ainda legível.
    - Se `esquecida`: "Esqueceu". Isso só aparece em dias anteriores, então pode nem aparecer nesta tela.
  - **Botões quando falta tomar:**
    - **"Tomei"**: botão principal, grande, preto com texto branco.
    - **"Tomar depois"**: botão secundário, com contorno. Só aparece se `pode_adiar`.
    - Se o cartão tiver 2 ou mais remédios faltando, mostre também o botão **"Tomei todos"** no fim do cartão.
- **Depois de "Tomar depois"**, mostre uma mensagem por 4 segundos: "Certo, vai junto com o Almoço". Em caso de erro, mostre a frase do erro de forma amigável.
- **Depois de "Tomei"**, dê um retorno imediato: o item vira ✓ na hora (otimista) e, se a chamada falhar, volta ao estado anterior.
- **Evite toque duplo:** desabilite o botão enquanto a chamada estiver em andamento.

### 2. Faixa de configuração (no topo da tela Hoje, só quando necessário)

- **Se `!instalado()`:** instrução com 3 passos ilustrados com ícones do iOS:
  1. Toque em **Compartilhar** (quadrado com seta).
  2. Toque em **"Adicionar à Tela de Início"**.
  3. Abra o app pelo ícone **Remédios**.
- **Se instalado, sem permissão de aviso:** botão grande "🔔 Ativar avisos", com a frase "Para o celular avisar na hora do remédio".
- Se `permissao() === "denied"`: "Os avisos estão bloqueados. Vá em Ajustes → Notificações → Remédios e ative."
- Quando tudo estiver ok, a faixa some.

### 3. Sem link (`token` nulo)

- Tela simples: "Peça o link de configuração para quem cuida dos seus remédios."

### 4. Estados

- **Carregando:** só o texto "Carregando…", sem skeleton animado.
- **Erro de rede:** "Sem internet. Tentando de novo…" e um botão "Tentar agora".
- **Nenhum remédio hoje:** "Hoje não tem remédio. 🙂"

## Fora do escopo agora

- Tela do cuidador (cadastro de remédios). Será feita depois, com login. Por enquanto, os cadastros são feitos direto no Supabase.
- WhatsApp, histórico, estoque, gráficos.

## Entrega

- Mantenha a lógica de `App.tsx`: recarregar ao abrir, ao voltar ao app e a cada 60 segundos. Separe em componentes (`TelaHoje`, `CartaoHorario`, `LinhaRemedio`, `FaixaConfiguracao`).
- `npm run build` precisa passar sem erros.
- Teste no tamanho do iPhone, com largura de 390px.
