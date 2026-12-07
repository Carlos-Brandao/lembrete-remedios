// Telas 15 (conectar) e 16 (conectado). O agente roda no Mac e BUSCA as mensagens
// (GET /eventos) de tempos em tempos; o webhook da rotina é opcional.
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownToLine, ArrowLeftRight, Bell, Check, Copy, Download, KeyRound, MessageCircle, Repeat, Send, Smartphone, Unplug,
} from "lucide-react";
import { cuidador, type StatusOpenBot } from "../lib/api";
import { Botao, LogoPet } from "../componentes/base";
import logoOpenBot from "../openbot-icon.svg";

const URL_AGENTE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/agente`;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "numeric", minute: "2-digit" });
const online = (s: StatusOpenBot | null) =>
  !!s?.ultimo_contato_em && Date.now() - new Date(s.ultimo_contato_em).getTime() < 10 * 60_000;

function Trio() {
  return (
    <div className="cuid-linha" aria-hidden>
      <LogoPet />
      <ArrowLeftRight style={{ color: "var(--tinta-suave)" }} />
      <img src={logoOpenBot} width={64} height={64} alt="" style={{ borderRadius: 16 }} />
      <ArrowLeftRight style={{ color: "var(--tinta-suave)" }} />
      <span className="cartao" style={{ width: 64, height: 64, display: "grid", placeItems: "center" }}><Smartphone /></span>
    </div>
  );
}

// WhatsApp do chip dela: a ponte na VPS busca os avisos com a própria chave (papel "whatsapp")
// e marca quando ela responde. Independe do Mac.
function CartaoWhatsApp({ s, ocupado, acao, copiar }: {
  s: StatusOpenBot; ocupado: boolean;
  acao: (f: () => Promise<unknown>, msg: string) => Promise<void>; copiar: (t: string) => void;
}) {
  const [nova, setNova] = useState<string | null>(null);
  const k = s.chaves?.find((c) => c.papel === "whatsapp");
  const ativo = !!k?.ultimo_uso_em && Date.now() - new Date(k.ultimo_uso_em).getTime() < 5 * 60_000;
  const gerar = () => acao(async () => setNova(await cuidador.criarChaveWhatsApp()), "Chave do WhatsApp criada");
  return (
    <>
      <p className="secao">WhatsApp do chip dela</p>
      <section className="cartao cuid-cartao">
        <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
          <span className="passo-num" style={{ background: "#e3f6e8", color: "#1f7a3a" }}><MessageCircle size={18} /></span>
          <span>
            <span className="cuid-nome" style={{ display: "block", fontSize: 17 }}>
              {!k ? "Não ligado" : ativo ? "Ligado" : k.ultimo_uso_em ? "Sem contato" : "Chave criada, esperando a VPS"}
            </span>
            <span className="cuid-sub">
              {k?.ultimo_uso_em
                ? `Último contato às ${hora(k.ultimo_uso_em)}. `
                : ""}
              Roda na VPS, junto com a Evolution API do chip. Manda os avisos por WhatsApp e marca quando ela responde “tomei”.
            </span>
          </span>
        </div>
        {nova ? (
          <>
            <div className="chave"><span>{nova}</span>
              <button type="button" className="link" style={{ fontSize: 15 }} onClick={() => copiar(nova)}><Copy /> Copiar</button></div>
            <p className="aux">
              Copie agora: a chave inteira só aparece esta vez. Na VPS, cole em REMEDIOS_API_KEY
              (sudoedit /etc/ponte-remedios.env), junto com o endereço abaixo em REMEDIOS_API_URL.
            </p>
            <div className="chave"><span>{URL_AGENTE}</span>
              <button type="button" className="link" style={{ fontSize: 15 }} onClick={() => copiar(URL_AGENTE)}><Copy /> Copiar</button></div>
          </>
        ) : k ? (
          <div className="chave"><span>{k.prefixo}</span>
            <button type="button" className="link" style={{ fontSize: 15 }} disabled={ocupado}
              onClick={() => confirm("Gerar uma chave nova para o WhatsApp? A atual para de funcionar.") && gerar()}>Trocar</button></div>
        ) : (
          <Botao variante="secundario" icone={<KeyRound />} disabled={ocupado} onClick={gerar}>Gerar chave do WhatsApp</Botao>
        )}
        {k && !nova && (
          <button type="button" className="link" disabled={ocupado}
            onClick={() => confirm("Desligar o WhatsApp? A chave da VPS para de funcionar na hora.") &&
              acao(cuidador.revogarChaveWhatsApp, "WhatsApp desligado")}>Desligar WhatsApp</button>
        )}
      </section>
    </>
  );
}

export function TelaOpenBot({ avisar }: { avisar: (t: string) => void }) {
  const [s, setS] = useState<StatusOpenBot | null>(null);
  const [chaveNova, setChaveNova] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [configurando, setConfigurando] = useState(false);

  const carregar = useCallback(async () => {
    const st = await cuidador.statusOpenBot();
    setS(st);
    setUrl(st.webhook_url ?? "");
  }, []);
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 30_000);
    return () => clearInterval(t);
  }, [carregar]);

  const acao = async (f: () => Promise<unknown>, msg: string) => {
    setOcupado(true);
    try { await f(); avisar(msg); await carregar(); }
    catch (e) { avisar((e as Error).message); }
    finally { setOcupado(false); }
  };
  const copiar = async (t: string) => { await navigator.clipboard.writeText(t); avisar("Copiado ✓"); };

  if (!s) return <p className="aux">Carregando…</p>;

  const teste = (
    <Botao variante="secundario" icone={<Send />} disabled={ocupado || !s.chave}
      onClick={() => acao(cuidador.enviarTeste, "Teste na fila. Chega em até 5 minutos.")}>
      Enviar aviso de teste
    </Botao>
  );

  // ---------------- 16 · Conectado ----------------
  if (s.chave && s.ultimo_contato_em && !configurando) {
    return (
      <>
        <Trio />
        <h1>OpenBot</h1>
        {online(s)
          ? <span className="status-ok">● Conectado · último contato às {hora(s.ultimo_contato_em)}</span>
          : <span className="status-off">● Sem contato desde {hora(s.ultimo_contato_em)}. Os avisos estão indo por push.</span>}
        {s.ultimo_erro && <p className="aux">Último problema: {s.ultimo_erro.erro} ({hora(s.ultimo_erro.em)})</p>}

        <p className="secao">Como ele avisa</p>
        <section className="cartao cuid-cartao">
          {[
            [Bell, "Na hora do bloco", "Manda a lista do que tomar."],
            [Repeat, "De 5 em 5 minutos", "Enquanto ela não marcar, por até 1 hora."],
            [ArrowDownToLine, "Depois de 1 hora", "O que faltou passa para o próximo bloco."],
          ].map(([I, t, d]) => {
            const Icone = I as typeof Bell;
            return (
              <div key={t as string} className="cuid-linha">
                <span className="passo-num" style={{ background: "var(--acento-suave)", color: "var(--acento)" }}><Icone size={18} /></span>
                <span><span className="cuid-nome" style={{ display: "block", fontSize: 17 }}>{t as string}</span><span className="cuid-sub">{d as string}</span></span>
              </div>
            );
          })}
        </section>
        <p className="aux">
          O alarme do Lembretes só sai com o Mac ligado e o OpenBot aberto. Se ele ficar 10 minutos sem buscar
          mensagens, o app manda por push. O WhatsApp vem da VPS e não depende do Mac.
        </p>

        <p className="secao">O que o agente pode fazer</p>
        <section className="cartao cuid-cartao">
          {[
            ["Ver o dia dela", "Blocos, remédios e o que já tomou.", s.permissoes?.ver_dia],
            ["Marcar como tomado", "Quando ela responder “tomei”.", s.permissoes?.marcar],
            ["Mudar remédios e blocos", "Desligado: o agente não mexe no cadastro.", s.permissoes?.cadastro],
          ].map(([t, d, v]) => (
            <div key={t as string} className="cuid-linha">
              <span className="cuid-linha__txt"><span className="cuid-nome" style={{ display: "block", fontSize: 17 }}>{t as string}</span><span className="cuid-sub">{d as string}</span></span>
              <strong style={{ color: v ? "var(--ok)" : "var(--tinta-suave)" }}>{v ? "Sim" : "Não"}</strong>
            </div>
          ))}
        </section>

        <p className="secao">Atividade de hoje</p>
        <section className="cartao cuid-cartao">
          {s.atividade.length === 0 && <p className="aux">Nada ainda hoje.</p>}
          {s.atividade.map((a, i) => (
            <div key={i} className="cuid-linha">
              <span className="passo-num" style={{ background: "#efe3fb", color: "#6b3fa0" }}>
                {a.tipo === "marcou" ? <Check size={18} /> : <Bell size={18} />}
              </span>
              <span>
                <span className="cuid-nome" style={{ display: "block", fontSize: 17 }}>
                  {a.tipo === "marcou" ? "Ela respondeu “tomei”" : `${a.quantos} ${a.quantos === 1 ? "aviso enviado" : "avisos enviados"}`}
                </span>
                <span className="cuid-sub">
                  {a.tipo === "marcou"
                    ? `${hora(a.em)} · marcado ${a.bloco} ${a.marcadas} de ${a.total}`
                    : `${hora(a.de)}${a.quantos > 1 ? ` – ${hora(a.em)}` : ""} · ${a.bloco}${a.canal === "push" ? " · por push" : ""}`}
                </span>
              </span>
            </div>
          ))}
        </section>

        <CartaoWhatsApp s={s} ocupado={ocupado} acao={acao} copiar={copiar} />

        {teste}
        <Botao variante="secundario" icone={<KeyRound />} onClick={() => setConfigurando(true)}>Ver configuração</Botao>
        <Botao variante="secundario" icone={<Unplug />} disabled={ocupado}
          onClick={() => confirm("Desconectar o OpenBot do Mac? A chave dele deixa de funcionar na hora. O WhatsApp continua.") &&
            acao(cuidador.revogarChave, "OpenBot desconectado")}>
          Desconectar OpenBot
        </Botao>
      </>
    );
  }

  // ---------------- 15 · Conectar ----------------
  const passo = (n: number, feito: boolean, atual: boolean) => (
    <span className={`passo-num ${feito ? "passo-num--ok" : atual ? "passo-num--atual" : ""}`}>{feito ? <Check size={18} /> : n}</span>
  );
  return (
    <>
      <Trio />
      <h1>OpenBot no celular dela</h1>
      <p className="aux" style={{ fontSize: 16 }}>
        O agente roda no seu Mac: na hora do bloco ele cria o alarme no app Lembretes do iPhone dela, e marca
        quando ela conclui o lembrete. O WhatsApp do chip dela é ligado à parte, mais abaixo.
      </p>

      <section className="cartao cuid-cartao">
        <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
          {passo(1, !!s.ultimo_contato_em, false)}
          <span><span className="cuid-nome" style={{ display: "block" }}>Instale o OpenBot no Mac</span>
            <span className="cuid-sub">Baixe em openbot.run. O Mac precisa ficar ligado para os avisos saírem.</span></span>
        </div>
      </section>

      <section className="cartao cuid-cartao" style={!s.chave ? { borderColor: "var(--acento)", borderWidth: 3 } : undefined}>
        <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
          {passo(2, !!s.chave && !chaveNova, !s.chave || !!chaveNova)}
          <span><span className="cuid-nome" style={{ display: "block" }}>Instale a skill Remédios e cole a chave</span>
            <span className="cuid-sub">A skill ensina o agente a ler o dia dela e marcar o que ela tomou.</span></span>
        </div>
        <a className="botao botao--principal" href="/openbot-skill-remedios.zip" download><Download /> <span>Baixar a skill</span></a>
        <div className="chave"><span>{URL_AGENTE}</span>
          <button type="button" className="link" style={{ fontSize: 15 }} onClick={() => copiar(URL_AGENTE)}><Copy /> Copiar</button></div>
        {chaveNova ? (
          <>
            <div className="chave"><span>{chaveNova}</span>
              <button type="button" className="link" style={{ fontSize: 15 }} onClick={() => copiar(chaveNova)}><Copy /> Copiar</button></div>
            <p className="aux">Copie agora: a chave inteira só aparece esta vez. Cole em REMEDIOS_API_KEY na skill.</p>
          </>
        ) : s.chave ? (
          <div className="chave"><span>{s.chave}</span>
            <button type="button" className="link" style={{ fontSize: 15 }} disabled={ocupado}
              onClick={() => confirm("Gerar uma chave nova? A atual para de funcionar.") &&
                acao(async () => setChaveNova(await cuidador.criarChave()), "Chave nova criada")}>Trocar</button></div>
        ) : (
          <Botao variante="secundario" icone={<KeyRound />} disabled={ocupado}
            onClick={() => acao(async () => setChaveNova(await cuidador.criarChave()), "Chave criada")}>Gerar chave</Botao>
        )}
      </section>

      <section className="cartao cuid-cartao">
        <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
          {passo(3, !!s.webhook_url, false)}
          <span><span className="cuid-nome" style={{ display: "block" }}>Endereço da rotina de avisos (opcional)</span>
            <span className="cuid-sub">
              Sem endereço, o agente busca as mensagens sozinho a cada minuto (recomendado: não precisa abrir o Mac
              para a internet). Se a rotina do OpenBot tiver um webhook público, cole aqui.
            </span></span>
        </div>
        <input className="entrada entrada--mono" placeholder="https://…/webhooks/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Botao variante="secundario" disabled={ocupado || url === (s.webhook_url ?? "")}
          onClick={() => acao(() => cuidador.salvarWebhook(url.trim() || null), "Endereço salvo")}>Salvar endereço</Botao>
      </section>

      <section className="cartao cuid-cartao">
        <div className="cuid-linha" style={{ alignItems: "flex-start" }}>
          {passo(4, false, false)}
          <span><span className="cuid-nome" style={{ display: "block" }}>No iPhone dela</span>
            <span className="cuid-sub">
              Compartilhe com o iCloud dela a lista “Remédios” do app Lembretes (o agente cria os alarmes nela) e
              ative as notificações de Lembretes. Opcional: o app OpenBot com só o chat do agente “Remédios”.
            </span></span>
        </div>
      </section>

      <CartaoWhatsApp s={s} ocupado={ocupado} acao={acao} copiar={copiar} />

      {teste}
      {configurando && <Botao variante="secundario" onClick={() => { setConfigurando(false); setChaveNova(null); }}>Voltar ao status</Botao>}
    </>
  );
}
