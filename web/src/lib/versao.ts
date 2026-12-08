// Recarrega o app quando sai uma versão nova, sem atrapalhar quem está usando:
// ao voltar para o app (estava em segundo plano) recarrega na hora; com o app aberto,
// só depois de 2 minutos sem ninguém tocar na tela.
const PARADO_MS = 2 * 60_000;
let ultimoToque = Date.now();
let novaVersao = false;

async function temVersaoNova(): Promise<boolean> {
  try {
    const r = await fetch(`/versao.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return false;
    const { versao } = await r.json();
    return typeof versao === "string" && versao !== __VERSAO__;
  } catch {
    return false;
  }
}

async function conferir(voltouAgora: boolean) {
  if (!novaVersao) novaVersao = await temVersaoNova();
  if (!novaVersao || document.visibilityState !== "visible") return;
  if (voltouAgora || Date.now() - ultimoToque > PARADO_MS) location.reload();
}

export function vigiarVersao() {
  if (import.meta.env.DEV) return;
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => { ultimoToque = Date.now(); }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") conferir(true); });
  setInterval(() => conferir(false), 5 * 60_000);
}
