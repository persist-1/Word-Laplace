import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/geist/latin-400.css";
import "@fontsource/geist/latin-500.css";
import "@fontsource/geist/latin-600.css";
import "@fontsource/dm-serif-display/latin-400.css";
import "./brand.css";
import "./style.css";
import "./typography.css";
import "./groups.css";
import "./readability.css";
import { bootstrap } from "./store";
import App from "./App";
await bootstrap();
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
