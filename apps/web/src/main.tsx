import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toasts } from "./components/ui";
import "./index.css";
import { AppShell } from "./pages/AppShell";
import { AuthPage } from "./pages/Auth";
import { Landing } from "./pages/Landing";

try {
  const t = localStorage.getItem("drake.theme");
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch {
  // storage unavailable
}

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
    </BrowserRouter>
  </StrictMode>,
);
