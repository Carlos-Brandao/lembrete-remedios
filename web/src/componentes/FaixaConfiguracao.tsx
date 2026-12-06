import { useState } from "react";
import { Bell, BellOff, Pill, Share, SquarePlus } from "lucide-react";
import { ativarAvisos, instalado, permissao, pushSuportado } from "../lib/push";
import { Botao } from "./base";

/** Tela 04: aparece só uma faixa por vez, conforme o caso. */
export function FaixaConfiguracao({ token }: { token: string }) {
  const [perm, setPerm] = useState(permissao);
  const [ocupado, setOcupado] = useState(false);

  if (!instalado()) {
    return (
      <section className="faixa" aria-label="Instalar o app">
        <h2>Coloque o app na tela do iPhone</h2>
        <div className="passo">
          <span className="passo__icone"><Share /></span>
          <div><strong>1. Toque em Compartilhar</strong><small>o quadrado com a seta, embaixo</small></div>
        </div>
        <div className="passo">
          <span className="passo__icone"><SquarePlus /></span>
          <div><strong>2. Toque em “Adicionar à Tela de Início”</strong></div>
        </div>
        <div className="passo">
          <span className="passo__icone"><Pill /></span>
          <div><strong>3. Abra o app pelo ícone Remédios</strong></div>
        </div>
      </section>
    );
  }
  if (!pushSuportado() || perm === "granted") return null;
  if (perm === "denied") {
    return (
      <section className="faixa faixa--branca" aria-label="Avisos bloqueados">
        <p className="faixa__titulo"><BellOff /> Os avisos estão bloqueados</p>
        <p>Vá em Ajustes → Notificações → Remédios e ative.</p>
      </section>
    );
  }
  return (
    <section className="faixa" aria-label="Ativar avisos">
      <p>Para o celular avisar na hora do remédio</p>
      <Botao
        icone={<Bell />}
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          try { await ativarAvisos(token); } finally { setPerm(permissao()); setOcupado(false); }
        }}
      >
        Ativar avisos
      </Botao>
    </section>
  );
}
