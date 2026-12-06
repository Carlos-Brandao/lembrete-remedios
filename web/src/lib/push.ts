// Web Push no iPhone só funciona com o app ADICIONADO À TELA DE INÍCIO (iOS 16.4+)
// e o pedido de permissão precisa vir de um toque da pessoa (botão).
import { api } from "./api";

export const pushSuportado = () => "serviceWorker" in navigator && "PushManager" in window;

/** true quando aberto como app instalado (tela de início), e não numa aba do Safari. */
export const instalado = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const permissao = () => ("Notification" in window ? Notification.permission : "denied");

export async function registrarSW() {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/sw.js");
}

/** Chamar SÓ dentro do clique de um botão. */
export async function ativarAvisos(token: string): Promise<boolean> {
  if (!pushSuportado()) return false;
  const ok = await Notification.requestPermission();
  if (ok !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64ParaBytes(import.meta.env.VITE_VAPID_PUBLIC_KEY),
    }));
  await api.salvarPush(token, sub.toJSON());
  return true;
}

function base64ParaBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
