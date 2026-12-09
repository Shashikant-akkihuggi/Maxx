import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "@max/ui/styles";
import { ThemeProvider } from "@max/ui";
import "../index.css";
import { App } from "./App";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    <ThemeProvider theme="workspace">
      <App />
    </ThemeProvider>
  </StrictMode>,
);
