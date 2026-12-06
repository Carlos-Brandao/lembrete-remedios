// ESQUELETO FUNCIONAL, sem visual. A lógica está pronta; o layout final vem do docs/PROMPT-TELAS.md.
import { useCallback, useEffect, useState } from "react";
import { api, pegarToken, type Dose } from "./lib/api";
import { ativarAvisos, instalado, permissao, pushSuportado } from "./lib/push";

export default function App() {
  const [token] = useState(pegarToken);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [perm, setPerm] = useState(permissao);

  const carregar = useCallback(async () => {
    if (!token) return;
    try {
      setDoses(await api.hoje(token));
      setErro(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [token]);

  // Recarrega ao abrir, ao voltar para o app (tocou na notificação) e a cada minuto.
  useEffect(() => {
    carregar();
    const vis = () => document.visibilityState === "visible" && carregar();
    document.addEventListener("visibilitychange", vis);
    const t = setInterval(carregar, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      clearInterval(t);
    };
  }, [carregar]);

  if (!token) return <p>Abra o link que você recebeu para configurar este celular.</p>;

  async function acao(f: () => Promise<unknown>, msg?: (r: unknown) => string) {
    try {
      const r = await f();
      if (msg) setAviso(msg(r));
      await carregar();
    } catch (e) {
      setAviso((e as Error).message);
    }
  }

  // Agrupa por horário, na ordem do dia.
  const grupos = new Map<string, Dose[]>();
  for (const d of doses ?? []) grupos.set(d.horario_id, [...(grupos.get(d.horario_id) ?? []), d]);

  return (
    <main>
      <h1>Remédios de hoje</h1>

      {!instalado() && <p>Para receber avisos: toque em Compartilhar → "Adicionar à Tela de Início".</p>}
      {instalado() && pushSuportado() && perm !== "granted" && (
        <button onClick={async () => { await ativarAvisos(token); setPerm(permissao()); }}>
          Ativar avisos
        </button>
      )}

      {aviso && <p role="status">{aviso}</p>}
      {erro && <p role="alert">{erro}</p>}
      {doses === null && !erro && <p>Carregando…</p>}
      {doses?.length === 0 && <p>Nenhum remédio hoje.</p>}

      {[...grupos.values()].map((lista) => {
        const h = lista[0];
        const pendentes = lista.filter((d) => d.status === "pendente");
        return (
          <section key={h.horario_id}>
            <h2>{h.horario} · {h.hora.slice(0, 5)}</h2>
            {lista.map((d) => (
              <div key={d.dose_id}>
                <p>
                  <strong>{d.remedio}</strong> — {d.dose}
                  {d.instrucao && <> ({d.instrucao})</>}
                  {d.adiada && <> · adiado</>}
                  {" · "}{d.status}
                </p>
                {d.status === "pendente" && (
                  <>
                    <button onClick={() => acao(() => api.tomei(token, d.dose_id))}>Tomei</button>
                    {d.pode_adiar && (
                      <button onClick={() => acao(() => api.tomarDepois(token, d.dose_id), (r) => `Vai junto com o ${r}`)}>
                        Tomar depois
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            {pendentes.length > 1 && (
              <button onClick={() => acao(() => api.tomeiHorario(token, h.horario_id))}>Tomei todos</button>
            )}
          </section>
        );
      })}
    </main>
  );
}
