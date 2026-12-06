// Login dela: e-mail e senha uma vez. A sessão e o token ficam guardados no aparelho,
// então ela não precisa entrar de novo.
import { useEffect, useState } from "react";
import { Hourglass, LogIn } from "lucide-react";
import { entrarPaciente, supabase, tokenDaSessao } from "../lib/api";
import { Botao, Estado, LogoPet } from "../componentes/base";

function frase(m: string) {
  if (/invalid login credentials/i.test(m)) return "Usuário ou senha errados.";
  if (m.includes("conta sem paciente")) return "Esta conta não está ligada a nenhuma paciente. Fale com quem cuida dos seus remédios.";
  return "Não deu certo. Tente de novo.";
}

export function Login({ aoEntrar }: { aoEntrar: (token: string) => void }) {
  const [verificando, setVerificando] = useState(true);
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Já tem sessão aberta (ex.: o token local foi apagado)? Busca o token sem pedir senha.
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        try { aoEntrar(await tokenDaSessao()); return; } catch { /* mostra o login */ }
      }
      setVerificando(false);
    });
  }, [aoEntrar]);

  if (verificando) return <Estado icone={<Hourglass />} titulo="Carregando…" />;

  return (
    <main className="pagina cuid">
      <header className="cuid-cab">
        <LogoPet />
        <div><h1>Meus remédios</h1><p>Entre uma vez. Depois o app abre direto.</p></div>
      </header>
      <form
        className="cuid-cartao cartao"
        onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          setErro(null);
          try { aoEntrar(await entrarPaciente(usuario.trim(), senha)); }
          catch (err) { setErro(frase((err as Error).message)); }
          finally { setOcupado(false); }
        }}
      >
        <label className="campo">
          <span>Usuário</span>
          <input className="entrada" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input className="entrada" type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && <p className="erro-form" role="alert">{erro}</p>}
        <Botao type="submit" icone={<LogIn />} disabled={ocupado}>Entrar</Botao>
      </form>
    </main>
  );
}
