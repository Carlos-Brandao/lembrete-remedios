import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { registrarSW } from "./lib/push";
import { vigiarVersao } from "./lib/versao";

const Cuidador = lazy(() => import("./cuidador/Cuidador"));
const ehCuidador = location.pathname.startsWith("/cuidador");

registrarSW();
vigiarVersao();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {ehCuidador ? <Suspense fallback={null}><Cuidador /></Suspense> : <App />}
  </StrictMode>,
);
