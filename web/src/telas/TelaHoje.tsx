import { rotuloAdiado } from "../lib/dia";
import { forwardRef } from "react";
import { AlarmClock, Bell, CheckCheck, ChevronRight, CircleCheck, ListChecks, Table2 } from "lucide-react";
import {
  comArtigo, concluido, dataPorExtenso, faltando, horaCurta, jaChegou, prazoPassagem, progresso,
  proximoBloco, remediosTexto, saudacao, type Bloco,
} from "../lib/dia";
import { BolinhaBloco, Botao, CheckDesenhado, LogoPet } from "../componentes/base";
import { FaixaConfiguracao } from "../componentes/FaixaConfiguracao";

export type Celebra = {
  horarioId: string;
  fase: "muito-bem" | "recolhendo";
  /** Confirmação parcial pela tela 02: [marcadas, total do bloco]. Não recolhe. */
  parcial?: [number, number];
};

type Props = {
  token: string;
  blocos: Bloco[];
  agora: number;
  atualId: string | null;
  celebra: Celebra | null;
  botaoFeitoId: string | null;
  abrindoId: string | null;
  tremeId: string | null;
  ocupado: boolean;
  onTomeiTodos: (b: Bloco) => void;
  onEscolher: (horarioId: string) => void;
  onResumo: () => void;
  onPular: () => void;
};

export function TelaHoje(p: Props) {
  const prog = progresso(p.blocos);
  return (
    <main className="pagina">
      <FaixaConfiguracao token={p.token} />
      <TopoPet />
      <CartaoProgresso blocos={p.blocos} atualId={p.atualId} tomadas={prog.tomadas} total={prog.total} faltam={prog.faltam} />

      {p.blocos.map((b) =>
        b.horario_id === p.atualId ? (
          <BlocoAgora
            key={b.horario_id}
            bloco={b}
            proximo={proximoBloco(p.blocos, b)}
            agora={p.agora}
            celebra={p.celebra?.horarioId === b.horario_id ? p.celebra : null}
            botaoFeito={p.botaoFeitoId === b.horario_id}
            abrindo={p.abrindoId === b.horario_id}
            treme={p.tremeId === b.horario_id}
            ocupado={p.ocupado}
            onTomeiTodos={() => p.onTomeiTodos(b)}
            onEscolher={() => p.onEscolher(b.horario_id)}
            onPular={p.onPular}
          />
        ) : (
          <BlocoLinha key={b.horario_id} bloco={b} onClick={() => p.onEscolher(b.horario_id)} />
        ),
      )}

      <Botao variante="secundario" icone={<Table2 />} onClick={p.onResumo}>Ver o dia todo</Botao>
    </main>
  );
}

export function TopoPet() {
  return (
    <header className="topo">
      <LogoPet />
      <h1>{saudacao()}</h1>
      <p>{dataPorExtenso()}</p>
    </header>
  );
}

export function CartaoProgresso({ blocos, atualId, tomadas, total, faltam }: {
  blocos: Bloco[]; atualId: string | null; tomadas: number; total: number; faltam: number;
}) {
  return (
    <section className="cartao progresso" aria-label="Progresso do dia">
      <div className="progresso__linha">
        <span className="progresso__tomou"><span key={tomadas} className="troca-texto">Tomou {tomadas} de {total}</span></span>
        <span className="progresso__faltam">{faltam > 0 ? `Faltam ${faltam}` : "Tudo tomado ✓"}</span>
      </div>
      <div className="barra" aria-hidden>
        {blocos.map((b) => (
          <span
            key={b.horario_id}
            className={`barra__seg ${concluido(b) ? "barra__seg--ok" : b.horario_id === atualId ? "barra__seg--agora" : ""}`}
          />
        ))}
      </div>
    </section>
  );
}

type AgoraProps = {
  bloco: Bloco;
  proximo: Bloco | null;
  agora: number;
  celebra: Celebra | null;
  botaoFeito: boolean;
  abrindo: boolean;
  treme: boolean;
  ocupado: boolean;
  onTomeiTodos: () => void;
  onEscolher: () => void;
  onPular: () => void;
};

const BlocoAgora = forwardRef<HTMLElement, AgoraProps>(function BlocoAgora(p, ref) {
  const b = p.bloco;
  const falta = faltando(b);
  const feito = !!p.celebra;

  return (
    <section
      ref={ref}
      id={`bloco-${b.horario_id}`}
      className={`agora ${feito ? "agora--feito" : ""} ${p.abrindo ? "abrindo" : ""} ${p.treme ? "treme" : ""}`}
      aria-live="polite"
      onClick={feito ? p.onPular : undefined}
    >
      <div className={`miolo ${p.celebra?.fase === "recolhendo" ? "miolo--fechado" : ""}`}>
        <div>
          {feito ? (
            <MuitoBem bloco={b} proximo={p.proximo} parcial={p.celebra!.parcial} />
          ) : (
            <>
              <span className="selo"><AlarmClock /> AGORA</span>
              <div className="agora__cab">
                <BolinhaBloco nome={b.horario} tamanho={60} />
                <div>
                  <h2 className="agora__nome">{b.horario}</h2>
                  <p className="agora__sub">{horaCurta(b.hora)} h · {remediosTexto(b.doses.length)}</p>
                </div>
              </div>

              {jaChegou(b, p.agora) && (
                <div className="insistencia">
                  <Bell />
                  <p>
                    <strong>Vou lembrar de 5 em 5 minutos.</strong>
                    {p.proximo
                      ? `Às ${prazoPassagem(b, p.proximo)}, o que faltar passa para ${comArtigo(p.proximo.horario)}.`
                      : `Às ${prazoPassagem(b, null)}, o que faltar fica como não tomado.`}
                  </p>
                </div>
              )}

              <ul className="lista-faltam">
                {falta.map((d) => (
                  <li key={d.dose_id}>
                    <span>{d.remedio}{d.adiada && <span className="etiqueta">{rotuloAdiado(d.adiado_de)}</span>}</span>
                  </li>
                ))}
              </ul>

              <Botao
                icone={p.botaoFeito ? <CheckDesenhado /> : <CheckCheck />}
                disabled={p.ocupado || p.botaoFeito}
                onClick={p.onTomeiTodos}
              >
                <span key={String(p.botaoFeito)} className="cruza">
                  {p.botaoFeito ? "Tomado" : `Tomei todos (${falta.length})`}
                </span>
              </Botao>
              <Botao variante="secundario" icone={<ListChecks />} disabled={p.ocupado} onClick={p.onEscolher}>
                Escolher quais tomei
              </Botao>
            </>
          )}
        </div>
      </div>
    </section>
  );
});

function MuitoBem({ bloco, proximo, parcial }: { bloco: Bloco; proximo: Bloco | null; parcial?: [number, number] }) {
  return (
    <div className="muito-bem">
      <span className="muito-bem__check"><CheckDesenhado /></span>
      <h2>{parcial ? `Marcado ✓ ${parcial[0]} de ${parcial[1]}` : "Muito bem!"}</h2>
      {!parcial && <p>{bloco.horario} completo ✓</p>}
      {!parcial && proximo && <small>Próximo: {proximo.horario}, às {horaCurta(proximo.hora)}</small>}
    </div>
  );
}

function BlocoLinha({ bloco, onClick }: { bloco: Bloco; onClick: () => void }) {
  const ok = concluido(bloco);
  return (
    <button type="button" className="cartao linha-bloco" onClick={onClick}>
      <BolinhaBloco nome={bloco.horario} />
      <span className="linha-bloco__txt">
        <span className="linha-bloco__nome" style={{ display: "block" }}>{bloco.horario}</span>
        <span className="linha-bloco__sub" style={{ display: "block" }}>
          {horaCurta(bloco.hora)} h · {remediosTexto(bloco.doses.length)}
        </span>
      </span>
      <span className="linha-bloco__fim">
        {ok ? <span className="tomado"><CircleCheck /> Tomado</span> : <ChevronRight />}
      </span>
    </button>
  );
}
