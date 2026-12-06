// Área do cuidador (/cuidador): login com link mágico e abas Blocos | Remédios | OpenBot.
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Bot, Layers, LogOut, Mail, Pill } from "lucide-react";
import { cuidador, supabase, type BlocoCad, type RemedioCad } from "../lib/api";
import { Aviso, Botao, Estado, LogoPet } from "../componentes/base";
import { EditarBloco, TelaBlocos } from "./Blocos";
import { EditarRemedio, TelaRemedios } from "./Remedios";
import { TelaOpenBot } from "./OpenBot";
import { Hourglass } from "lucide-react";

type Aba = "blocos" | "remedios" | "openbot";
type Edicao = { tipo: "bloco" | "remedio"; id: string | null } | null;

export default function Cuidador() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (sessao === undefined) return <div className="cuid"><Estado icone={<Hourglass />} titulo="Carregando…" /></div>;
  if (!sessao) return <Login />;
  return <Area />;
}

function Login() {
  const [email, setEmail] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <main className="pagina cuid">
      <header className="cuid-cab">
        <LogoPet />
        <div><h1>Área do cuidador</h1><p>Entre com o seu e-mail. Mandamos um link.</p></div>
      </header>
      {enviado ? (
        <p className="cartao cuid-cartao">Pronto. Abra o link que chegou em <strong>{email}</strong> neste aparelho.</p>
      ) : (
        <form
          className="cuid-cartao cartao"
          onSubmit={async (e) => {
            e.preventDefault();
            setOcupado(true);
            setErro(null);
            try { await cuidador.entrar(email.trim()); setEnviado(true); }
            catch (err) { setErro((err as Error).message); }
            finally { setOcupado(false); }
          }}
        >
          <label className="campo">
            <span>E-mail</span>
            <input className="entrada" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {erro && <p className="erro-form" role="alert">{erro}</p>}
          <Botao type="submit" icone={<Mail />} disabled={ocupado}>Enviar link de entrada</Botao>
        </form>
      )}
    </main>
  );
}

function Area() {
  const [aba, setAba] = useState<Aba>("blocos");
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [blocos, setBlocos] = useState<BlocoCad[] | null>(null);
  const [remedios, setRemedios] = useState<RemedioCad[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; chave: number } | null>(null);
  const avisar = useCallback((texto: string) => setAviso({ texto, chave: Date.now() }), []);
  const sumir = useCallback(() => setAviso(null), []);

  const carregar = useCallback(async () => {
    try {
      const [b, r] = await Promise.all([cuidador.listarBlocos(), cuidador.listarRemedios()]);
      setBlocos(b);
      setRemedios(r);
      setErro(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const fechar = async (msg?: string) => {
    setEdicao(null);
    window.scrollTo({ top: 0 });
    if (msg) avisar(msg);
    await carregar();
  };

  if (erro && !blocos)
    return (
      <main className="pagina cuid">
        <p className="erro-form" role="alert">{erro.includes("sem paciente") ? "Este login ainda não está ligado a nenhuma pessoa. Veja o README (vincular cuidador)." : erro}</p>
        <Botao variante="secundario" icone={<LogOut />} onClick={() => cuidador.sair()}>Sair</Botao>
      </main>
    );
  if (!blocos || !remedios) return <div className="cuid"><Estado icone={<Hourglass />} titulo="Carregando…" /></div>;

  let conteudo;
  if (edicao?.tipo === "bloco") {
    conteudo = <EditarBloco id={edicao.id} blocos={blocos} remedios={remedios} onVoltar={() => setEdicao(null)} onSalvo={fechar} />;
  } else if (edicao?.tipo === "remedio") {
    conteudo = <EditarRemedio id={edicao.id} blocos={blocos} remedios={remedios} onVoltar={() => setEdicao(null)} onSalvo={fechar} />;
  } else {
    conteudo = (
      <>
        <nav className="abas" role="tablist" aria-label="Seções">
          <button role="tab" aria-selected={aba === "blocos"} onClick={() => setAba("blocos")}><Layers /> Blocos</button>
          <button role="tab" aria-selected={aba === "remedios"} onClick={() => setAba("remedios")}><Pill /> Remédios</button>
          <button role="tab" aria-selected={aba === "openbot"} onClick={() => setAba("openbot")}><Bot /> OpenBot</button>
        </nav>
        {aba === "blocos" && <TelaBlocos blocos={blocos} onEditar={(id) => setEdicao({ tipo: "bloco", id })} />}
        {aba === "remedios" && <TelaRemedios blocos={blocos} remedios={remedios} onEditar={(id) => setEdicao({ tipo: "remedio", id })} />}
        {aba === "openbot" && <TelaOpenBot avisar={avisar} />}
        <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => cuidador.sair()}>
          <LogOut /> Sair
        </button>
      </>
    );
  }

  return (
    <main className="pagina cuid">
      {conteudo}
      {aviso && <Aviso texto={aviso.texto} chave={aviso.chave} aoSumir={sumir} />}
    </main>
  );
}
