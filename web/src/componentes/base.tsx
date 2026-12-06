import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useEffect, useState } from "react";
import {
  CloudSun, Coffee, Moon, Pill, Sun, Sunrise, Sunset, type LucideIcon,
} from "lucide-react";
import logoPet from "../logo-pet.svg";
import { CORES_BLOCO, iconeDoBloco, type IconeBloco } from "../lib/dia";

const ICONES: Record<IconeBloco, LucideIcon> = {
  sunrise: Sunrise, coffee: Coffee, sun: Sun, "cloud-sun": CloudSun, sunset: Sunset, moon: Moon, pill: Pill,
};

export function IconeDoBloco({ icone }: { icone: IconeBloco }) {
  const I = ICONES[icone];
  return <I style={{ color: CORES_BLOCO[icone].icone }} />;
}

export function iconeBloco(nome: string) {
  const chave = iconeDoBloco(nome);
  return { Icone: ICONES[chave], cores: CORES_BLOCO[chave] };
}

export function BolinhaBloco({ nome, icone, tamanho = 52 }: { nome?: string; icone?: IconeBloco; tamanho?: number }) {
  const chave = icone ?? iconeDoBloco(nome ?? "");
  const Icone = ICONES[chave];
  const cores = CORES_BLOCO[chave];
  return (
    <span className="bolinha" style={{ width: tamanho, height: tamanho, background: cores.fundo, color: cores.icone }} aria-hidden>
      <Icone strokeWidth={2.2} />
    </span>
  );
}

type BotaoProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: "principal" | "secundario" | "ok";
  icone?: ReactNode;
};
export function Botao({ variante = "principal", icone, children, className = "", ...resto }: BotaoProps) {
  return (
    <button type="button" className={`botao botao--${variante} ${className}`} {...resto}>
      {icone}
      <span>{children}</span>
    </button>
  );
}

export function LogoPet() {
  return (
    <div className="logo-pet">
      <img src={logoPet} alt="" />
    </div>
  );
}

/** ✓ que se desenha (stroke-dashoffset). */
export function CheckDesenhado() {
  return (
    <svg className="check-desenha" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polyline points="4 12.5 9.5 18 20 6.5" />
    </svg>
  );
}

/** Aviso fixo embaixo: entra, fica 4 s e sai. Trocar a `chave` reinicia. */
export function Aviso({ texto, chave, aoSumir }: { texto: string; chave: number; aoSumir: () => void }) {
  const [saindo, setSaindo] = useState(false);
  useEffect(() => {
    setSaindo(false);
    const t1 = setTimeout(() => setSaindo(true), 4000);
    const t2 = setTimeout(aoSumir, 4180);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [chave, aoSumir]);
  return (
    <div key={chave} className={`aviso ${saindo ? "aviso--saindo" : ""}`} role="status" aria-live="polite">
      {texto}
    </div>
  );
}

/** Telas 05 a 08: ícone grande + frase centralizada. */
export function Estado({ icone, titulo, texto, pet, children }: {
  icone: ReactNode; titulo: string; texto?: string; pet?: boolean; children?: ReactNode;
}) {
  return (
    <main className="estado">
      {pet && <LogoPet />}
      {icone}
      <h1>{titulo}</h1>
      {texto && <p>{texto}</p>}
      {children}
    </main>
  );
}
