import { ChevronLeft, CircleCheck, CircleX, Clock } from "lucide-react";
import { blocoAtual, estadoDose, horaCurta, jaChegou, type Bloco, type EstadoDose } from "../lib/dia";
import { iconeBloco } from "../componentes/base";

const ICONE: Record<EstadoDose, { Icone: typeof Clock; classe: string; rotulo: string }> = {
  tomou: { Icone: CircleCheck, classe: "e-tomou", rotulo: "Tomou" },
  nao_tomou: { Icone: CircleX, classe: "e-nao", rotulo: "Não tomou" },
  mais_tarde: { Icone: Clock, classe: "e-tarde", rotulo: "Mais tarde" },
};

/** Tela 03: o dia todo, só leitura. */
export function TelaResumo({ blocos, agora, onVoltar }: { blocos: Bloco[]; agora: number; onVoltar: () => void }) {
  const atual = blocoAtual(blocos, agora);
  return (
    <main className="pagina resumo">
      <button type="button" className="link" onClick={onVoltar}><ChevronLeft /> Hoje</button>
      <h1>O dia todo</h1>
      <p className="legenda">
        {(Object.keys(ICONE) as EstadoDose[]).map((k) => {
          const { Icone, classe, rotulo } = ICONE[k];
          return <span key={k} className={classe}><Icone /> {rotulo}</span>;
        })}
      </p>

      <section className="cartao tabela">
        {blocos.map((b) => {
          const { Icone, cores } = iconeBloco(b.horario);
          const tomadas = b.doses.filter((d) => d.status === "tomada").length;
          const completo = tomadas === b.doses.length;
          const passou = jaChegou(b, agora) && b.horario_id !== atual?.horario_id;
          const cor = completo ? "var(--ok)" : passou ? "var(--nao)" : "var(--tinta-suave)";
          const futuro = !jaChegou(b, agora) && tomadas === 0;
          return (
            <div key={b.horario_id}>
              <div className="grupo-cab" style={{ background: cores.fundo }}>
                <span style={{ color: cores.icone, display: "flex" }}><Icone /></span>
                <span>{b.horario} · {horaCurta(b.hora)}</span>
                <span style={{ color: cor }}>{futuro ? "–" : tomadas}/{b.doses.length}</span>
              </div>
              {b.doses.map((d) => {
                const e = estadoDose(d, b, atual, agora);
                const { Icone: I, classe, rotulo } = ICONE[e];
                return (
                  <div key={d.dose_id} className={`resumo-linha ${e === "nao_tomou" ? "resumo-linha--nao" : ""}`}>
                    <span>{d.remedio}</span>
                    <span className={classe} role="img" aria-label={rotulo}><I /></span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>
    </main>
  );
}
