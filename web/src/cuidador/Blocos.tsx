import { useState } from "react";
import { AlarmClock, Check, ChevronLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { cuidador, type BlocoCad, type IconeBlocoCad, type RemedioCad } from "../lib/api";
import { horaCurta, remediosTexto } from "../lib/dia";
import { BolinhaBloco, Botao, IconeDoBloco, LogoPet } from "../componentes/base";

const ICONES: IconeBlocoCad[] = ["sunrise", "coffee", "sun", "cloud-sun", "sunset", "moon"];

export function contarDoses(blocos: BlocoCad[]) {
  return blocos.reduce((n, b) => n + b.remedios.length, 0);
}

/** Tela 10. */
export function TelaBlocos({ blocos, onEditar }: { blocos: BlocoCad[]; onEditar: (id: string | null) => void }) {
  return (
    <>
      <header className="cuid-cab">
        <LogoPet />
        <div>
          <h1>Blocos de remédio</h1>
          <p>{blocos.length} {blocos.length === 1 ? "bloco" : "blocos"} · {contarDoses(blocos)} doses por dia</p>
        </div>
      </header>
      {blocos.map((b) => (
        <section key={b.id} className="cartao cuid-cartao">
          <div className="cuid-linha">
            <BolinhaBloco icone={b.icone} tamanho={48} />
            <div className="cuid-linha__txt">
              <div className="cuid-nome">{b.nome}</div>
              <div className="cuid-sub">{horaCurta(b.hora)} h · {remediosTexto(b.remedios.length)}</div>
            </div>
            <button type="button" className="botao-mini" onClick={() => onEditar(b.id)}><Pencil /> Editar</button>
          </div>
          {b.remedios.length > 0 && (
            <div className="chips">{b.remedios.map((r) => <span key={r.id} className="chip">{r.nome}</span>)}</div>
          )}
        </section>
      ))}
      <Botao icone={<Plus />} onClick={() => onEditar(null)}>Novo bloco</Botao>
    </>
  );
}

/** Tela 11 (também "Novo bloco"). */
export function EditarBloco({ id, blocos, remedios, onVoltar, onSalvo }: {
  id: string | null; blocos: BlocoCad[]; remedios: RemedioCad[];
  onVoltar: () => void; onSalvo: (msg: string) => void;
}) {
  const atual = blocos.find((b) => b.id === id);
  const [nome, setNome] = useState(atual?.nome ?? "");
  const [hora, setHora] = useState(atual?.hora.slice(0, 5) ?? "");
  const [icone, setIcone] = useState<IconeBlocoCad>(atual?.icone ?? "pill");
  const [marcados, setMarcados] = useState<Set<string>>(
    new Set(remedios.filter((r) => id && r.horarios.includes(id)).map((r) => r.id)),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const nomeBloco = (bid: string) => blocos.find((b) => b.id === bid)?.nome;
  const emUso = remedios.filter((r) => r.ativo);
  const ordenados = [...emUso].sort((a, b) => Number(marcados.has(b.id)) - Number(marcados.has(a.id)));

  async function salvar() {
    setErro(null);
    if (!nome.trim() || !hora) return setErro("Preencha o nome e o horário.");
    setOcupado(true);
    try {
      // Remédios pausados que já estavam no bloco continuam nele.
      const pausados = remedios.filter((r) => !r.ativo && id && r.horarios.includes(id)).map((r) => r.id);
      await cuidador.salvarBloco({ id, nome, hora, icone, remedios: [...marcados, ...pausados] });
      onSalvo("Bloco salvo ✓");
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }

  async function excluir() {
    if (!id || !confirm(`Excluir o bloco ${atual?.nome}?`)) return;
    setOcupado(true);
    try {
      await cuidador.excluirBloco(id);
      onSalvo("Bloco excluído");
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }

  return (
    <>
      <button type="button" className="link" onClick={onVoltar}><ChevronLeft /> Blocos</button>
      <h1>{id ? "Editar bloco" : "Novo bloco"}</h1>
      <label className="campo">
        <span>Nome do bloco</span>
        <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Café da manhã" />
      </label>
      <label className="campo">
        <span>Horário</span>
        <span style={{ position: "relative" }}>
          <input className="entrada" type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          <AlarmClock style={{ position: "absolute", right: 14, top: 14, width: 22, color: "var(--acento)", pointerEvents: "none" }} />
        </span>
      </label>
      <div className="campo">
        <span>Ícone</span>
        <div className="icones">
          {ICONES.map((i) => (
            <button key={i} type="button" aria-pressed={icone === i} aria-label={i} onClick={() => setIcone(i)}>
              <BolinhaBloco icone={i} tamanho={48} />
            </button>
          ))}
        </div>
      </div>
      <div className="campo">
        <span style={{ display: "flex", justifyContent: "space-between" }}>
          Remédios deste bloco <span style={{ color: "var(--acento)" }}>{marcados.size} de {emUso.length}</span>
        </span>
        <div className="cartao marcar-lista">
          {ordenados.map((r) => {
            const outros = r.horarios.filter((h) => h !== id).map(nomeBloco).filter(Boolean);
            return (
              <label key={r.id}>
                <input
                  type="checkbox"
                  checked={marcados.has(r.id)}
                  onChange={() => setMarcados((s) => {
                    const n = new Set(s);
                    if (n.has(r.id)) n.delete(r.id); else n.add(r.id);
                    return n;
                  })}
                />
                <span>
                  <span className="cuid-nome" style={{ display: "block", fontSize: 18 }}>{r.nome}</span>
                  {outros.length > 0 && <span className="cuid-sub">já está em: {outros.join(", ")}</span>}
                </span>
              </label>
            );
          })}
          {emUso.length === 0 && <p className="aux" style={{ padding: 14 }}>Nenhum remédio cadastrado ainda.</p>}
        </div>
      </div>
      {erro && <p className="erro-form" role="alert">{erro}</p>}
      <Botao icone={<Check />} disabled={ocupado} onClick={salvar}>Salvar bloco</Botao>
      {id && (
        <Botao variante="secundario" icone={<Trash2 />} disabled={ocupado} onClick={excluir}>Excluir bloco</Botao>
      )}
    </>
  );
}

export { IconeDoBloco };
