import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { GlassDefs, Toasts } from "./components/ui";
import "./index.css";
import { AppShell } from "./pages/AppShell";
import { AuthPage } from "./pages/Auth";
import { Landing } from "./pages/Landing";

// Always resolve to an explicit theme so the `dark:` variant and tokens agree.
function applyTheme() {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem("drake.theme");
  } catch {
    // storage unavailable
  }
  const dark = pref ? pref === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
applyTheme();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/app/*" element={<AppShell />} />
        <Route path="*" element={<Landing />} />
      </Routes>
      <Toasts />
      <GlassDefs />
    </BrowserRouter>
  </StrictMode>,
);
