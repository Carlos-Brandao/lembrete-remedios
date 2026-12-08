// Telas dela (ENTREGA.md §3, MOTION.md). Navegação sem router: estado `nav`.
// A lógica de recarga (ao abrir, ao voltar ao app e a cada 60 s) é a mesma do esqueleto.
import { useCallback, useEffect, useRef, useState } from "react";
import { Hourglass, RefreshCw, Smile, Unlink, WifiOff } from "lucide-react";
import { api, esquecerToken, pegarToken, type Dose } from "./lib/api";
import {
  agruparBlocos, blocoAtual, chaveDia, comArtigo, faltando, minutosAgora, progresso, type Bloco,
} from "./lib/dia";
import { Aviso, Botao, Estado } from "./componentes/base";
import { TelaHoje, type Celebra } from "./telas/TelaHoje";
import { TelaEscolher } from "./telas/TelaEscolher";
import { TelaResumo } from "./telas/TelaResumo";
import { Parabens } from "./telas/Parabens";
import { Login } from "./telas/Login";

type Nav = { tela: "hoje" } | { tela: "bloco"; horarioId: string } | { tela: "resumo" };

const CHAVE_PARABENS = "lembrete.parabens";
const ERRO_TOQUE = "Não deu certo. Tente de novo.";

/** Mensagens do banco → frases para ela. */
function frase(e: unknown) {
  const m = (e as Error)?.message ?? "";
  if (m.includes("não há outro horário")) return "Não tem outro horário hoje.";
  if (m.includes("não pode ser adiado")) return "Este remédio não pode ficar para depois.";
  if (m.includes("já está no próximo")) return "Este remédio já está no próximo horário.";
  return ERRO_TOQUE;
}

const ehErroDeRede = (m: string) => !navigator.onLine || /fetch|network|rede|load failed/i.test(m);

export default function App() {
  const [token, setToken] = useState(pegarToken);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const [nav, setNav] = useState<Nav>({ tela: "hoje" });
  const [otimistas, setOtimistas] = useState<Set<string>>(new Set());
  const [celebra, setCelebra] = useState<Celebra | null>(null);
  const [botaoFeitoId, setBotaoFeitoId] = useState<string | null>(null);
  const [abrindoId, setAbrindoId] = useState<string | null>(null);
  const [tremeId, setTremeId] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null);
  const [parabens, setParabens] = useState(false);

  const trava = useRef(false); // evita toque duplo antes do re-render
  const timers = useRef<number[]>([]);
  const blocosRef = useRef<Bloco[]>([]);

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

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // ---- Dados derivados (com as marcações otimistas por cima) ----
  const visiveis = (doses ?? []).map((d) =>
    otimistas.has(d.dose_id) && d.status === "pendente" ? { ...d, status: "tomada" as const } : d,
  );
  const blocos = agruparBlocos(visiveis);
  blocosRef.current = blocos;
  const agora = minutosAgora();
  const atualId = celebra?.horarioId ?? blocoAtual(blocos, agora)?.horario_id ?? null;

  // ---- Utilidades ----
  const mostrarAviso = useCallback((texto: string) => setAviso({ texto, chave: Date.now() }), []);
  const sumirAviso = useCallback(() => setAviso(null), []);
  const agendar = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));
  const limparTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const marcarOtimista = (ids: string[], sim: boolean) =>
    setOtimistas((s) => {
      const n = new Set(s);
      ids.forEach((id) => (sim ? n.add(id) : n.delete(id)));
      return n;
    });
  const tremer = (id: string) => {
    setTremeId(id);
    agendar(320, () => setTremeId(null));
  };

  /** Fim da sequência: recolhe, abre o próximo bloco ou mostra Parabéns. */
  const finalizar = useCallback(() => {
    limparTimers();
    setCelebra(null);
    setBotaoFeitoId(null);
    const prox = blocoAtual(blocosRef.current, minutosAgora());
    if (!prox) {
      const hoje = chaveDia();
      if (localStorage.getItem(CHAVE_PARABENS) !== hoje) {
        localStorage.setItem(CHAVE_PARABENS, hoje);
        setParabens(true);
      }
      return;
    }
    setAbrindoId(prox.horario_id);
    requestAnimationFrame(() =>
      document.getElementById(`bloco-${prox.horario_id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
    agendar(500, () => setAbrindoId(null));
  }, []);

  /** Momento "Muito bem!" (1,2 s) → recolhe (320 ms) → próximo. */
  const celebrar = (horarioId: string, inicio: number) => {
    agendar(inicio, () => setCelebra({ horarioId, fase: "muito-bem" }));
    agendar(inicio + 1200, () => setCelebra({ horarioId, fase: "recolhendo" }));
    agendar(inicio + 1520, finalizar);
  };

  // ---- Ações ----
  async function tomeiTodos(b: Bloco) {
    if (trava.current || !token) return;
    trava.current = true;
    setOcupado(true);
    const ids = faltando(b).map((d) => d.dose_id);
    setBotaoFeitoId(b.horario_id);
    marcarOtimista(ids, true);
    celebrar(b.horario_id, 300);
    try {
      await api.tomeiHorario(token, b.horario_id);
      await carregar();
      marcarOtimista(ids, false);
    } catch {
      limparTimers();
      marcarOtimista(ids, false);
      setCelebra(null);
      setBotaoFeitoId(null);
      tremer(b.horario_id);
      mostrarAviso(ERRO_TOQUE);
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  async function confirmarEscolha(b: Bloco, marcadas: Dose[]): Promise<string[]> {
    if (!token) return [];
    const res = await Promise.allSettled(marcadas.map((d) => api.tomei(token, d.dose_id)));
    const ok = marcadas.filter((_, i) => res[i].status === "fulfilled");
    const falhas = marcadas.filter((_, i) => res[i].status === "rejected").map((d) => d.remedio);
    marcarOtimista(ok.map((d) => d.dose_id), true);
    if (falhas.length) return falhas;

    setNav({ tela: "hoje" });
    const total = faltando(b).length;
    window.scrollTo({ top: 0 });
    if (ok.length === total) {
      celebrar(b.horario_id, 0);
    } else {
      setCelebra({ horarioId: b.horario_id, fase: "muito-bem", parcial: [ok.length, total] });
      agendar(1200, () => setCelebra(null));
    }
    carregar().then(() => marcarOtimista(ok.map((d) => d.dose_id), false));
    return [];
  }

  async function tomeiAtrasado(d: Dose) {
    if (!token) return;
    try {
      await api.tomeiAtrasado(token, d.dose_id);
      mostrarAviso(`Pronto, marquei ${d.remedio} ✓`);
      await carregar();
    } catch (e) {
      mostrarAviso(frase(e));
      throw e;
    }
  }

  async function tomarDepois(d: Dose) {
    if (!token) return;
    try {
      const destino = await api.tomarDepois(token, d.dose_id);
      mostrarAviso(`Certo, vai junto com ${comArtigo(destino)}`);
      await new Promise((r) => setTimeout(r, 240)); // a linha recolhe antes de sumir
      await carregar();
    } catch (e) {
      mostrarAviso(frase(e));
      throw e;
    }
  }

  // ---- Estados (05 a 08) ----
  if (!token) return <Login aoEntrar={setToken} />;

  if (doses === null) {
    if (erro && /token inválido/.test(erro))
      return (
        <Estado pet icone={<Unlink />} titulo="Seu acesso mudou." texto="Entre de novo com o seu usuário e senha.">
          <Botao onClick={() => { esquecerToken(); setErro(null); setToken(null); }}>Entrar de novo</Botao>
        </Estado>
      );
    if (erro && ehErroDeRede(erro))
      return (
        <Estado icone={<WifiOff />} titulo="Sem internet." texto="Tentando de novo…">
          <Botao icone={<RefreshCw />} onClick={carregar}>Tentar agora</Botao>
        </Estado>
      );
    if (erro)
      return (
        <Estado icone={<WifiOff />} titulo="Não deu certo." texto="Tentando de novo…">
          <Botao icone={<RefreshCw />} onClick={carregar}>Tentar agora</Botao>
        </Estado>
      );
    return <Estado icone={<Hourglass />} titulo="Carregando…" />;
  }

  if (doses.length === 0) return <Estado pet icone={<Smile />} titulo="Hoje não tem remédio." />;

  // ---- Telas ----
  let tela;
  const blocoNav = nav.tela === "bloco" ? blocos.find((b) => b.horario_id === nav.horarioId) : undefined;
  if (nav.tela === "bloco" && blocoNav) {
    tela = (
      <TelaEscolher
        key={blocoNav.horario_id}
        bloco={blocoNav}
        passadas={doses.filter((d) => d.adiada && d.adiado_de === blocoNav.horario)}
        onConfirmar={(ds) => confirmarEscolha(blocoNav, ds)}
        onTomarDepois={tomarDepois}
        onTomeiAtrasado={tomeiAtrasado}
        onVoltar={() => setNav({ tela: "hoje" })}
      />
    );
  } else if (nav.tela === "resumo") {
    tela = <TelaResumo blocos={blocos} agora={agora} onVoltar={() => setNav({ tela: "hoje" })} />;
  } else {
    tela = (
      <TelaHoje
        token={token}
        blocos={blocos}
        agora={agora}
        atualId={atualId}
        celebra={celebra}
        botaoFeitoId={botaoFeitoId}
        abrindoId={abrindoId}
        tremeId={tremeId}
        ocupado={ocupado}
        onTomeiTodos={tomeiTodos}
        onEscolher={(horarioId) => {
          window.scrollTo({ top: 0 });
          setNav({ tela: "bloco", horarioId });
        }}
        onResumo={() => {
          window.scrollTo({ top: 0 });
          setNav({ tela: "resumo" });
        }}
        onPular={() => celebra && !celebra.parcial && finalizar()}
      />
    );
  }

  return (
    <>
      {tela}
      {parabens && (
        <Parabens blocos={blocos} total={progresso(blocos).total} onFechar={() => setParabens(false)} />
      )}
      {aviso && <Aviso texto={aviso.texto} chave={aviso.chave} aoSumir={sumirAviso} />}
    </>
  );
}
