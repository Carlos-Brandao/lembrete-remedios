// Área do cuidador (/cuidador): login com usuário e senha (ou link por e-mail) e abas Blocos | Remédios | OpenBot.
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Bot, KeyRound, Layers, LogIn, LogOut, Mail, Pill } from "lucide-react";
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

function frase(m: string) {
  if (/invalid login credentials/i.test(m)) return "Usuário ou senha errados.";
  return m;
}

function Login() {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [comLink, setComLink] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setErro(null);
    try {
      if (comLink) { await cuidador.entrar(usuario.trim()); setEnviado(true); }
      else await cuidador.entrarComSenha(usuario.trim().toLowerCase(), senha);
    } catch (err) {
      setErro(frase((err as Error).message));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="pagina cuid">
      <header className="cuid-cab">
        <LogoPet />
        <div><h1>Área do cuidador</h1><p>{comLink ? "Mandamos um link para o seu e-mail." : "Entre com o seu usuário e senha."}</p></div>
      </header>
      {enviado ? (
        <p className="cartao cuid-cartao">Pronto. Abra o link que chegou em <strong>{usuario}</strong> neste aparelho.</p>
      ) : (
        <form className="cuid-cartao cartao" onSubmit={enviar}>
          <label className="campo">
            <span>{comLink ? "E-mail" : "Usuário ou e-mail"}</span>
            <input className="entrada" type={comLink ? "email" : "text"} required autoComplete={comLink ? "email" : "username"}
              autoCapitalize="none" autoCorrect="off" spellCheck={false} value={usuario} onChange={(e) => setUsuario(e.target.value)} />
          </label>
          {!comLink && (
            <label className="campo">
              <span>Senha</span>
              <input className="entrada" type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </label>
          )}
          {erro && <p className="erro-form" role="alert">{erro}</p>}
          <Botao type="submit" icone={comLink ? <Mail /> : <LogIn />} disabled={ocupado}>
            {comLink ? "Enviar link de entrada" : "Entrar"}
          </Botao>
          <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => { setComLink(!comLink); setErro(null); }}>
            {comLink ? "Entrar com usuário e senha" : "Esqueci a senha / ainda não tenho senha"}
          </button>
        </form>
      )}
    </main>
  );
}

/** O cuidador escolhe o usuário e a senha para entrar sem link. */
function MinhaConta({ avisar }: { avisar: (t: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (aberto) cuidador.meuUsuario().then((u) => setUsuario(u ?? "")).catch(() => {});
  }, [aberto]);

  if (!aberto)
    return (
      <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => setAberto(true)}>
        <KeyRound /> Meu usuário e senha
      </button>
    );

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (senha && senha.length < 8) return setErro("A senha precisa de pelo menos 8 caracteres.");
    if (senha !== senha2) return setErro("As duas senhas estão diferentes.");
    setOcupado(true);
    try {
      const u = await cuidador.definirUsuario(usuario);
      if (senha) await cuidador.definirSenha(senha);
      setSenha(""); setSenha2(""); setAberto(false);
      avisar(senha ? `Pronto. Entre com o usuário ${u} e a nova senha.` : `Pronto. Seu usuário é ${u}.`);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className="cuid-cartao cartao" onSubmit={salvar}>
      <h2>Meu usuário e senha</h2>
      <label className="campo">
        <span>Usuário</span>
        <input className="entrada" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="ex.: carlos" />
      </label>
      <label className="campo">
        <span>Nova senha (deixe em branco para manter)</span>
        <input className="entrada" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
      </label>
      <label className="campo">
        <span>Repita a nova senha</span>
        <input className="entrada" type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} />
      </label>
      {erro && <p className="erro-form" role="alert">{erro}</p>}
      <Botao type="submit" icone={<KeyRound />} disabled={ocupado}>Salvar</Botao>
      <button type="button" className="link" style={{ alignSelf: "center" }} onClick={() => setAberto(false)}>Cancelar</button>
    </form>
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
        <p className="erro-form" role="alert">{erro.includes("sem paciente") ? "Este login não é de cuidador. Se você entrou com a conta da paciente, saia e entre com a sua." : erro}</p>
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
        <MinhaConta avisar={avisar} />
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
