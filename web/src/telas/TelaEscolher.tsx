import { rotuloAdiado } from "../lib/dia";
import { useState } from "react";
import { ArrowRight, Check, ChevronLeft, CircleCheck, CircleX, Hand } from "lucide-react";
import type { Dose } from "../lib/api";
import { faltando, horaCurta, type Bloco } from "../lib/dia";
import { BolinhaBloco, Botao } from "../componentes/base";

type Props = {
  bloco: Bloco;
  /** Doses deste bloco que passaram para um bloco seguinte (aparecem lá; aqui só o aviso). */
  passadas?: Dose[];
  /** Marca as doses; devolve os nomes das que falharam (vazio = tudo certo). */
  onConfirmar: (doses: Dose[]) => Promise<string[]>;
  onTomarDepois: (d: Dose) => Promise<void>;
  onTomeiAtrasado: (d: Dose) => Promise<void>;
  onVoltar: () => void;
};

/** Tela 02: tudo começa marcado; ela desmarca o que NÃO tomou. */
export function TelaEscolher({ bloco, passadas = [], onConfirmar, onTomarDepois, onTomeiAtrasado, onVoltar }: Props) {
  const falta = faltando(bloco);
  const tomadas = bloco.doses.filter((d) => d.status === "tomada");
  const esquecidas = bloco.doses.filter((d) => d.status === "esquecida");
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [saindo, setSaindo] = useState<string | null>(null);
  const [falhas, setFalhas] = useState<string[]>([]);

  const marcadas = falta.filter((d) => !desmarcadas.has(d.dose_id));
  const alternar = (id: string) =>
    setDesmarcadas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  async function confirmar() {
    if (marcadas.length === 0) return onVoltar();
    setOcupado(true);
    const erros = await onConfirmar(marcadas);
    setOcupado(false);
    setFalhas(erros);
  }

  async function atrasado(d: Dose) {
    setOcupado(true);
    try {
      await onTomeiAtrasado(d);
    } catch {
      // o aviso com o motivo já aparece embaixo
    } finally {
      setOcupado(false);
    }
  }

  async function depois(d: Dose) {
    setOcupado(true);
    try {
      await onTomarDepois(d);
      setSaindo(d.dose_id);
    } catch {
      // o aviso com o motivo já aparece embaixo
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="pagina">
      <button type="button" className="link" onClick={onVoltar}><ChevronLeft /> Voltar</button>

      <header className="cab-bloco">
        <BolinhaBloco nome={bloco.horario} tamanho={72} />
        <div>
          <h1>{bloco.horario}</h1>
          <p>{horaCurta(bloco.hora)} h</p>
        </div>
      </header>

      {falta.length > 0 && (
        <p className="dica"><Hand /> <span>Toque no remédio que você NÃO tomou para desmarcar.</span></p>
      )}

      {falhas.length > 0 && (
        <p className="dica" role="alert" style={{ color: "var(--nao)" }}>
          Não deu para marcar: {falhas.join(", ")}. Tente de novo.
        </p>
      )}

      {falta.map((d) => {
        const marcada = !desmarcadas.has(d.dose_id);
        const detalhe = [d.dose, d.instrucao].filter(Boolean).join(" · ");
        return (
          <div key={d.dose_id} className={`linha-marcar ${saindo === d.dose_id ? "sai-linha" : ""}`}>
            <button
              type="button"
              className={`marcar ${marcada ? "" : "marcar--nao"}`}
              aria-pressed={marcada}
              onClick={() => alternar(d.dose_id)}
              disabled={ocupado}
            >
              <span className="caixa" aria-hidden>{marcada && <Check strokeWidth={3.5} key="v" />}</span>
              <span>
                <span className="marcar__nome" style={{ display: "block" }}>
                  {d.remedio}{d.adiada && <span className="etiqueta">{rotuloAdiado(d.adiado_de)}</span>}
                </span>
                {marcada
                  ? <span className="marcar__det" style={{ display: "block" }}>{detalhe}</span>
                  : <span className="marcar__nao" style={{ display: "block" }}>Não tomei</span>}
              </span>
            </button>
            {d.pode_adiar && (
              <button type="button" className="link" disabled={ocupado} onClick={() => depois(d)}>
                Tomar depois
              </button>
            )}
          </div>
        );
      })}

      {tomadas.map((d) => (
        <div key={d.dose_id} className="cartao ja-tomado">
          <NomeDose d={d} />
          <span className="ja-tomado__estado"><CircleCheck /> Tomado</span>
        </div>
      ))}

      {esquecidas.map((d) => (
        <div key={d.dose_id} className="cartao ja-tomado ja-tomado--nao">
          <NomeDose d={d} />
          <span className="ja-tomado__estado"><CircleX /> Não tomado</span>
          <button type="button" className="tomei-atrasado" disabled={ocupado} onClick={() => atrasado(d)}>
            <Check strokeWidth={3} /> Tomei atrasado
          </button>
        </div>
      ))}

      {passadas.map((d) => (
        <div key={d.dose_id} className="cartao ja-tomado ja-tomado--passou">
          <NomeDose d={d} />
          <span className="ja-tomado__estado"><ArrowRight /> Foi para {d.horario}</span>
        </div>
      ))}

      {falta.length > 0 ? (
        <Botao icone={<Check />} disabled={ocupado} onClick={confirmar}>
          {marcadas.length === 0
            ? "Voltar sem marcar"
            : <>Confirmar: tomei <span key={marcadas.length} className="troca-texto">{marcadas.length}</span> de {falta.length}</>}
        </Botao>
      ) : (
        <Botao variante="secundario" icone={<ChevronLeft />} onClick={onVoltar}>Voltar</Botao>
      )}
    </main>
  );
}

function NomeDose({ d }: { d: Dose }) {
  return (
    <span className="ja-tomado__nome">
      {d.remedio}
      <small>{d.dose}</small>
    </span>
  );
}
