import { useState } from "react";
import { Check, Heart } from "lucide-react";
import { horaCurta, type Bloco } from "../lib/dia";
import { Botao, LogoPet } from "../componentes/base";

/** Tela 09: aparece uma vez por dia, só fecha no botão. */
export function Parabens({ blocos, total, onFechar }: { blocos: Bloco[]; total: number; onFechar: () => void }) {
  const [saindo, setSaindo] = useState(false);
  const primeiro = blocos[0];
  return (
    <div className={`parabens ${saindo ? "parabens--saindo" : ""}`} role="dialog" aria-modal="true" aria-label="Parabéns">
      <div className="parabens__pet"><LogoPet /></div>
      <h1>Parabéns!</h1>
      <p>Você tomou todos os {total} remédios de hoje.</p>
      <div className="barra" aria-hidden>
        {blocos.map((b, i) => (
          <span key={b.horario_id} className="barra__seg" style={{ ["--i" as string]: i }} />
        ))}
      </div>
      {primeiro && <span className="ate-amanha"><Heart /> Até amanhã às {horaCurta(primeiro.hora)}</span>}
      <Botao icone={<Check />} onClick={() => { setSaindo(true); setTimeout(onFechar, 200); }}>Fechar</Botao>
    </div>
  );
}
