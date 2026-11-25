import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/host-grotesk/index.css";
import "@fontsource/fragment-mono/400.css";
import "@fontsource/vt323/400.css";
import "./design/tokens.css";
import "./design/base.css";
import { App } from "./app/App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
