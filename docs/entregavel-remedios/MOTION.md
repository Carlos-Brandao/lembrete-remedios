# Motion · ações dela (telas 01, 01b, 02, 09)

> Este arquivo complementa o `ENTREGA.md` e libera animação **só nos pontos listados aqui**. O "sem animação decorativa" continua valendo para todo o resto.
> Referências visuais: `telas/01b-bloco-concluido.png`, `telas/09-parabens.png` e `telas/motion-storyboard.png`.

## Princípios

- **Cada movimento explica uma mudança.** Ela precisa ver que deu certo e para onde a coisa foi. Nada é enfeite.
- Calmo: nada pisca e nada fica em loop. A maioria das animações fica entre 150 e 400 ms, e a mais longa tem 500 ms.
- Só `transform` e `opacity`. As exceções são as cores e o recolher do cartão (ver abaixo).
- Use `@media (prefers-reduced-motion: reduce)`. Nesse modo, tudo vira **fade de 150 ms** sem deslocamento, e as telas de "Muito bem!" e "Parabéns" continuam aparecendo.
- Sem biblioteca: CSS (transitions e keyframes) e, no máximo, a Web Animations API.

## Tokens (em `:root`)

```css
--ease-out: cubic-bezier(0.2, 0, 0, 1);     /* entrar, recolher */
--ease-in-out: cubic-bezier(0.4, 0, 0.2, 1); /* trocar estado */
--ease-pop: cubic-bezier(0.34, 1.56, 0.64, 1); /* leve pulo: check grande e pet */
--t-tap: 100ms; --t-fast: 150ms; --t-base: 240ms; --t-slow: 400ms;
```

## 1. Tomei todos → bloco concluído (tela 01 → 01b → 01)

| Tempo | O que acontece | Valores |
|---|---|---|
| 0 | Toque no botão | `:active { transform: scale(.97) }`, 100 ms `--ease-out`. Na soltura, volta em 160 ms. |
| 100 ms | O botão confirma | O rótulo faz cross-fade para "✓ Tomado" (180 ms). O check SVG se desenha com `stroke-dashoffset` (300 ms `--ease-out`). O botão fica desabilitado. |
| 300 ms | **Momento "Muito bem!"** (tela 01b) | O cartão anima `background-color` e `border-color` para `#EEF6EF` e `--ok` (240 ms). O conteúdo troca por: check grande de 84 px com `scale .6→1` (400 ms `--ease-pop`), "Muito bem!" com 34/700 em verde, "Café da manhã completo ✓" e "Próximo: Almoço, às 12:00". **Fica 1,2 s.** |
| 1,5 s | Recolhe | O cartão vira a linha compacta "✓ Tomado". Use `grid-template-rows: 1fr → 0fr` no miolo (320 ms `--ease-out`), não `height`. O segmento do bloco na barra de progresso anima `transform: scaleX(0→1)` com `transform-origin: left` e cor verde (400 ms). O texto "Tomou X de 17" troca com fade vertical de 8 px (160 ms). |
| 1,9 s | Próximo bloco | O próximo bloco com remédio faltando abre como AGORA: o miolo vai de `0fr → 1fr` (360 ms) e o selo aparece com fade (200 ms, atraso de 80 ms). Depois, `scrollIntoView({behavior:"smooth", block:"start"})`. |

- **Otimista:** a sequência começa no toque, sem esperar o servidor. Se a chamada falhar, siga o item 4.
- **Toque durante o momento "Muito bem!":** pula direto para o estado final, sem empilhar animação.
- **Se for o último bloco do dia:** depois do recolher, abra o item 3 no lugar do "Próximo".

## 2. Escolher quais tomei (tela 02)

- **Desmarcar:** o fundo da linha vai a `#F4E9DF` e a borda a `--linha` (150 ms). A caixa esvazia. "Não tomei" aparece com fade (150 ms).
- **Marcar:** a caixa enche de verde (150 ms), e o ✓ entra com `scale .6→1` (180 ms `--ease-pop`).
- **Botão "Confirmar: tomei X de N":** o número troca com fade vertical de 8 px (160 ms).
- **Ao confirmar:** volta para a tela 01 e roda o item 1 a partir do momento "Muito bem!". Se faltar alguma dose do bloco, use o texto "Marcado ✓ 4 de 5" no lugar de "Muito bem!" e **não** recolha o bloco.

## 3. Dia completo → Parabéns (tela 09)

1. O último bloco passa pelo item 1 até a barra encher.
2. **+400 ms:** a tela cheia de Parabéns entra com fade (250 ms).
3. **+500 ms:** o logo do pet vai de `scale .85→1` (500 ms `--ease-pop`). O brilho radial atrás vai de `opacity 0→1→.6` uma única vez (900 ms).
4. **+650 ms:** "Parabéns!" e a frase sobem 12 px com fade (300 ms). Os segmentos verdes da barra entram um a um, com 40 ms entre cada.
5. **Não fecha sozinha.** Ela fecha no botão "Fechar" (fade de 200 ms).
6. Aparece **uma vez por dia**. Guarde a data no `localStorage`.

## 4. Retornos e erros

- **Aviso "Tomar depois"** ("Certo, vai junto com o Almoço"):
  - Fica fixo embaixo, acima da área segura (`safe-area`), com fundo `--tinta`, texto branco 21/700 e raio 20.
  - Sobe 16 px com fade (220 ms), fica 4 s e some com fade (180 ms).
  - A linha do remédio sai do bloco atual recolhendo (240 ms).
- **Erro após um toque otimista:**
  - O item volta ao estado anterior (200 ms).
  - Faz um tremor leve: `translateX` 0 → −4 → 4 → −4 → 0, em 300 ms.
  - Mostra o aviso "Não deu certo. Tente de novo." no mesmo formato do aviso de adiar.
- **Faixa de insistência** ("Vou lembrar de 5 em 5 minutos"): é estática. O ícone de sino só balança uma vez (rotação de ±12°, 400 ms) quando chega um aviso novo com o app aberto.

## Critérios de aceite

- [ ] Com "Reduzir movimento" ligado no iPhone, não há deslocamento nem escala, só fades.
- [ ] Tocar em "Tomei todos" duas vezes rápido não duplica a chamada nem a animação.
- [ ] A sequência 1 inteira leva menos de 2,5 s, e ela consegue ler "Muito bem!" com calma.
- [ ] A tela de Parabéns aparece só uma vez por dia.
- [ ] Nenhuma animação derruba quadros (60 fps) num iPhone 11. Teste no aparelho de verdade.
