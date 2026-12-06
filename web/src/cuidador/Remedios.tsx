import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { cuidador, type BlocoCad, type FormaRemedio, type RemedioCad } from "../lib/api";
import { Botao, IconeDoBloco, LogoPet } from "../componentes/base";
import { CORES_BLOCO } from "../lib/dia";
import { contarDoses } from "./Blocos";

const FORMAS: FormaRemedio[] = ["comprimido", "cápsula", "gotas", "ml"];
const DIAS = ["D", "S", "T", "Q", "Q", "S", "S"];
const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function EtiquetaBloco({ b }: { b: BlocoCad }) {
  const c = CORES_BLOCO[b.icone];
  return (
    <span className="chip chip--bloco" style={{ background: c.fundo, borderColor: c.icone }}>
      <IconeDoBloco icone={b.icone} /> {b.nome}
    </span>
  );
}

export function textoDias(d: number[] | null) {
  if (!d) return null;
  if (d.length === 1) return `só ${DIAS_NOME[d[0]]}`;
  return d.map((x) => DIAS_NOME[x].slice(0, 3)).join(", ");
}

/** Tela 12. */
export function TelaRemedios({ blocos, remedios, onEditar }: {
  blocos: BlocoCad[]; remedios: RemedioCad[]; onEditar: (id: string | null) => void;
}) {
  const [busca, setBusca] = useState("");
  const lista = remedios.filter((r) => semAcento(r.nome).includes(semAcento(busca.trim())));
  const ordemBloco = (r: RemedioCad) => Math.min(...r.horarios.map((h) => blocos.findIndex((b) => b.id === h)).filter((i) => i >= 0), 99);
  lista.sort((a, b) => ordemBloco(a) - ordemBloco(b) || a.nome.localeCompare(b.nome));
  return (
    <>
      <header className="cuid-cab">
        <LogoPet />
        <div>
          <h1>Remédios</h1>
          <p>{remedios.length} {remedios.length === 1 ? "remédio" : "remédios"} · {contarDoses(blocos)} doses por dia</p>
        </div>
      </header>
      <label style={{ position: "relative" }}>
        <Search style={{ position: "absolute", left: 14, top: 15, width: 22, color: "var(--tinta-suave)" }} />
        <input className="entrada" style={{ paddingLeft: 46, fontWeight: 400 }} placeholder="Buscar remédio"
          value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar remédio" />
      </label>
      <Botao icone={<Plus />} onClick={() => onEditar(null)}>Novo remédio</Botao>
      <section className="cartao" style={{ overflow: "hidden" }}>
        {lista.map((r, i) => (
          <button key={r.id} type="button" onClick={() => onEditar(r.id)}
            className="cuid-linha" style={{ width: "100%", textAlign: "left", background: "none", border: 0,
              borderTop: i ? "1px solid var(--linha)" : 0, padding: "14px 16px", cursor: "pointer", font: "inherit" }}>
            <span className="cuid-linha__txt" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="cuid-nome">{r.nome}{!r.ativo && <span className="chip" style={{ marginLeft: 8, fontSize: 13 }}>pausado</span>}</span>
              <span className="cuid-sub">{[r.dose, r.instrucao, textoDias(r.dias_semana)].filter(Boolean).join(" · ")}</span>
              <span className="chips">
                {r.horarios.map((h) => blocos.find((b) => b.id === h)).filter(Boolean).map((b) => <EtiquetaBloco key={b!.id} b={b!} />)}
              </span>
            </span>
            <ChevronRight style={{ width: 22, color: "var(--tinta-suave)", flex: "none" }} />
          </button>
        ))}
        {lista.length === 0 && <p className="aux" style={{ padding: 16 }}>{busca ? "Nada encontrado." : "Nenhum remédio ainda."}</p>}
      </section>
    </>
  );
}

function Interruptor({ titulo, texto, ligado, onChange }: { titulo: string; texto: string; ligado: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="cuid-linha" style={{ padding: "14px 16px", cursor: "pointer" }}>
      <span className="cuid-linha__txt">
        <span className="cuid-nome" style={{ display: "block" }}>{titulo}</span>
        <span className="cuid-sub">{texto}</span>
      </span>
      <span className="interruptor">
        <input type="checkbox" role="switch" checked={ligado} onChange={(e) => onChange(e.target.checked)} />
        <span />
      </span>
    </label>
  );
}

/** Tela 13 (também "Novo remédio") e 14 (confirmar exclusão). */
export function EditarRemedio({ id, blocos, remedios, onVoltar, onSalvo }: {
  id: string | null; blocos: BlocoCad[]; remedios: RemedioCad[];
  onVoltar: () => void; onSalvo: (msg: string) => void;
}) {
  const r = remedios.find((x) => x.id === id);
  const [nome, setNome] = useState(r?.nome ?? "");
  const [qtd, setQtd] = useState(r?.quantidade != null ? String(r.quantidade).replace(".", ",") : "1");
  const [forma, setForma] = useState<FormaRemedio>(r?.forma ?? "comprimido");
  const [instrucao, setInstrucao] = useState(r?.instrucao ?? "");
  const [horarios, setHorarios] = useState<string[]>(r?.horarios ?? []);
  const [dias, setDias] = useState<number[] | null>(r?.dias_semana ?? null);
  const [podeAdiar, setPodeAdiar] = useState(r?.pode_adiar ?? true);
  const [ativo, setAtivo] = useState(r?.ativo ?? true);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const nomesBlocos = horarios.map((h) => blocos.find((b) => b.id === h)?.nome).filter(Boolean) as string[];
  const doDos = (n: string) => (/^(tarde|noite|manh)/i.test(n) ? `da ${n}` : `do ${n}`);
  const listaBlocos = nomesBlocos.length > 1
    ? `${nomesBlocos.slice(0, -1).map(doDos).join(", ")} e ${doDos(nomesBlocos.at(-1)!)}`
    : nomesBlocos.map(doDos).join("");

  async function salvar() {
    setErro(null);
    const quantidade = Number(qtd.replace(",", "."));
    setOcupado(true);
    try {
      await cuidador.salvarRemedio({
        id, nome, quantidade, forma, instrucao: instrucao || null, horarios, dias_semana: dias,
        pode_adiar: podeAdiar, ativo,
      });
      onSalvo(id ? "Remédio salvo ✓ Vale a partir da próxima dose." : "Remédio criado ✓");
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  }

  async function excluir() {
    if (!id) return;
    setOcupado(true);
    try {
      await cuidador.excluirRemedio(id);
      onSalvo(`${nome} excluído`);
    } catch (e) {
      setErro((e as Error).message);
      setConfirmar(false);
      setOcupado(false);
    }
  }

  return (
    <>
      <button type="button" className="link" onClick={onVoltar}><ChevronLeft /> Remédios</button>
      <h1>{id ? "Editar remédio" : "Novo remédio"}</h1>

      <label className="campo">
        <span>Nome (como está na caixa)</span>
        <input className="entrada" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Metformina 850 mg" />
        <span className="aux">Ela vai ler este nome na tela.</span>
      </label>

      <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
        <label className="campo" style={{ width: 100 }}>
          <span>Quantidade</span>
          <input className="entrada" inputMode="decimal" style={{ textAlign: "center", minHeight: 94 }}
            value={qtd} onChange={(e) => setQtd(e.target.value)} />
        </label>
        <div className="campo" style={{ flex: 1 }}>
          <span>Forma</span>
          <div className="formas">
            {FORMAS.map((f) => <button key={f} type="button" aria-pressed={forma === f} onClick={() => setForma(f)}>{f}</button>)}
          </div>
        </div>
      </div>

      <label className="campo">
        <span>Instrução (opcional)</span>
        <input className="entrada" value={instrucao} onChange={(e) => setInstrucao(e.target.value)} placeholder="Durante a refeição" />
        <span className="aux">Aparece embaixo do nome.</span>
      </label>

      <div className="campo">
        <span>Em quais blocos ela toma</span>
        <div className="chips">
          {blocos.map((b) => {
            const sel = horarios.includes(b.id);
            const c = CORES_BLOCO[b.icone];
            return (
              <button key={b.id} type="button" className="chip" aria-pressed={sel}
                style={sel ? { background: c.fundo, borderColor: c.icone } : undefined}
                onClick={() => setHorarios((h) => (sel ? h.filter((x) => x !== b.id) : [...h, b.id]))}>
                <IconeDoBloco icone={b.icone} /> {b.nome}
              </button>
            );
          })}
        </div>
        <span className="aux">Toque para marcar. Pode escolher mais de um.</span>
      </div>

      <div className="campo">
        <span>Dias</span>
        <div className="formas" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <button type="button" aria-pressed={dias === null} onClick={() => setDias(null)}>Todo dia</button>
          <button type="button" aria-pressed={dias !== null} onClick={() => setDias(dias ?? [new Date().getDay()])}>Escolher dias</button>
        </div>
        {dias !== null && (
          <div className="dias" role="group" aria-label="Dias da semana">
            {DIAS.map((d, i) => (
              <button key={i} type="button" aria-pressed={dias.includes(i)} aria-label={DIAS_NOME[i]}
                onClick={() => setDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i].sort())}>
                {d}
              </button>
            ))}
          </div>
        )}
      </div>

      <section className="cartao" style={{ overflow: "hidden" }}>
        <Interruptor titulo="Pode “Tomar depois”" texto="Mostra o botão para adiar para o próximo bloco."
          ligado={podeAdiar} onChange={setPodeAdiar} />
        <div style={{ borderTop: "1px solid var(--linha)" }} />
        <Interruptor titulo="Em uso" texto="Desligue para pausar sem apagar o histórico." ligado={ativo} onChange={setAtivo} />
      </section>

      {erro && <p className="erro-form" role="alert">{erro}</p>}
      <Botao icone={<Check />} disabled={ocupado} onClick={salvar}>Salvar</Botao>
      {id && (
        <Botao variante="secundario" icone={<Trash2 />} style={{ color: "var(--nao)", borderColor: "var(--nao)" }}
          disabled={ocupado} onClick={() => setConfirmar(true)}>Excluir remédio</Botao>
      )}

      {confirmar && (
        <div className="painel-fundo" onClick={() => setConfirmar(false)}>
          <div className="painel" role="dialog" aria-modal="true" aria-labelledby="titulo-excluir" onClick={(e) => e.stopPropagation()}>
            <span className="painel__icone"><Trash2 /></span>
            <h2 id="titulo-excluir" style={{ fontSize: 24 }}>Excluir {r?.nome}?</h2>
            <p>{listaBlocos ? `Sai ${listaBlocos} a partir de hoje. ` : ""}O que ela já tomou continua no histórico.</p>
            <p className="aux">Se for só uma pausa, desligue “Em uso”.</p>
            <Botao className="botao--perigo" icone={<Trash2 />} disabled={ocupado} onClick={excluir}>Excluir</Botao>
            <Botao variante="secundario" onClick={() => setConfirmar(false)}>Cancelar</Botao>
          </div>
        </div>
      )}
    </>
  );
}
