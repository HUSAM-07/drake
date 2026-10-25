import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { GlassDefs, Toasts } from "./components/ui";
import "./index.css";
import { AppShell } from "./pages/AppShell";
import { AuthPage } from "./pages/Auth";
import { Landing } from "./pages/Landing";
import { PrivacyPage, TermsPage } from "./pages/Legal";
import { ContextDemoPage } from "./pages/ContextDemo";
import { TraceDemoPage } from "./pages/TraceDemo";

// shipwith is black by default; light is an explicit opt-in from the sidebar toggle.
function applyTheme() {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem("shipwith.theme") ?? localStorage.getItem("drake.theme");
  } catch {
    // storage unavailable
  }
  const dark = pref !== "light";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
applyTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/trace-demo" element={<TraceDemoPage />} />
        <Route path="/context-demo" element={<ContextDemoPage />} />
        <Route path="/app/*" element={<AppShell />} />
        <Route path="*" element={<Landing />} />
      </Routes>
      <Toasts />
      <GlassDefs />
    </BrowserRouter>
  </StrictMode>,
);
