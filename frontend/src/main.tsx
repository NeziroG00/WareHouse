import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/cairo";
import "./index.css"; // ملف Tailwind/shadcn
import "./app.css";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
