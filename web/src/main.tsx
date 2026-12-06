import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { registrarSW } from "./lib/push";

const Cuidador = lazy(() => import("./cuidador/Cuidador"));
const ehCuidador = location.pathname.startsWith("/cuidador");

registrarSW();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {ehCuidador ? <Suspense fallback={null}><Cuidador /></Suspense> : <App />}
  </StrictMode>,
);
