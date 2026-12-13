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
const root = createRoot(document.getElementById("root")!);
try {
  await bootstrap();
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
} catch {
  root.render(
    <main className="startup-error">
      <div className="inline-error" role="alert">
        无法读取学习数据，原数据已保留。
        <button onClick={() => location.reload()}>重试</button>
      </div>
    </main>,
  );
}
