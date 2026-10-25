import { Menu } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { BotPanel } from "../components/BotPanel";
import { ChatView } from "../components/Chat";
import { CommandPalette, NewBotDialog, NewGroupDialog } from "../components/Dialogs";
import { Sidebar } from "../components/Sidebar";
import { NewProjectDialog, ProjectPage } from "./ProjectPage";
import { Thinking } from "../components/ui";
import { morphSpring } from "../lib/liquid";
import { api, getToken, setToken } from "../lib/api";
import { actions, disconnect, useStore } from "../lib/store";
import { CliApprovePage, ComputerPage, ConnectPage, GroupPage, InboxPage, OpenRouterCallbackPage, SettingsPage, SkillsPage } from "./AppPages";
import { ContextPage } from "./ContextPage";
import { TracePage } from "./TracePage";

function BotRoute({ panelOpen, setPanelOpen }: { panelOpen: boolean; setPanelOpen: (v: boolean) => void }) {
  const { id = "" } = useParams();
  const bot = useStore((s) => s.bots[id]);
  if (!bot) return <Navigate to="/app" replace />;
  return (
    <>
      <ChatView bot={bot} panelOpen={panelOpen} onTogglePanel={() => setPanelOpen(!panelOpen)} />
      <AnimatePresence>
        {panelOpen && (
          <motion.div
            key="panel"
            initial={{ opacity: 0, x: 40, scaleX: 0.86, filter: "blur(12px)" }}
            animate={{ opacity: 1, x: 0, scaleX: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
            exit={{ opacity: 0, x: 40, scaleX: 0.9, filter: "blur(10px)" }}
            transition={morphSpring}
            style={{ originX: 1 }}
            className="fixed inset-y-0 right-0 z-30 w-full max-w-[400px] p-2.5 lg:static lg:z-auto lg:w-[380px] lg:pl-0"
          >
            <BotPanel bot={bot} onClose={() => setPanelOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Home() {
  const bots = useStore((s) => Object.values(s.bots));
  const first = bots.filter((b) => !b.hidden).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.createdAt - b.createdAt)[0];
  return first ? <Navigate to={`/app/bot/${first.id}`} replace /> : <div className="flex flex-1 items-center justify-center text-sm text-muted">Create your first bot with the + button.</div>;
}

export function AppShell() {
  const [ready, setReady] = useState(false);
  const [drawer, setDrawer] = useState(false);
  // false = closed; true = no project; a string = create the bot in that project.
  const [newBot, setNewBot] = useState<boolean | string>(false);
  const [newProject, setNewProject] = useState(false);
  const [newGroup, setNewGroup] = useState(false);
  const [palette, setPalette] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const logout = useCallback(async () => {
    await api.logout().catch(() => {});
    setToken(null);
    disconnect();
    navigate("/login");
  }, [navigate]);

  useEffect(() => {
    if (!getToken()) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      return;
    }
    actions
      .boot()
      .then(() => setReady(true))
      .catch(() => {
        setToken(null);
        navigate("/login", { replace: true });
      });
    const onUnauthorized = () => {
      setToken(null);
      navigate("/login", { replace: true });
    };
    window.addEventListener("shipwith:unauthorized", onUnauthorized);
    return () => window.removeEventListener("shipwith:unauthorized", onUnauthorized);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setDrawer(false), [location.pathname]);

  if (!ready) {
    return (
      <div className="wallpaper flex h-full items-center justify-center">
        <Thinking label="Waking your bots" />
      </div>
    );
  }

  return (
    <div className="wallpaper flex h-full overflow-hidden">
      <div className={`fixed inset-y-0 left-0 z-40 w-[312px] p-2.5 transition-transform duration-500 ease-[var(--ease-spring)] md:static md:translate-x-0 md:pr-0 ${drawer ? "translate-x-0" : "-translate-x-[105%]"}`}>
        <Sidebar onNew={() => setNewBot(true)} onNewGroup={() => setNewGroup(true)} onNewProject={() => setNewProject(true)} onSearch={() => setPalette(true)} onLogout={logout} onNavigate={() => setDrawer(false)} />
      </div>
      {drawer && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setDrawer(false)} />}
      <button className="btn btn-glass btn-icon fixed top-3 left-3 z-30 h-11 w-11 md:hidden" onClick={() => setDrawer(true)} aria-label="Open sidebar">
        <Menu size={19} />
      </button>
      <main className="relative flex min-w-0 flex-1 bg-[color-mix(in_oklab,var(--bg-2)_55%,transparent)]">
        <Routes>
          <Route index element={<Home />} />
          <Route path="bot/:id" element={<BotRoute panelOpen={panelOpen} setPanelOpen={setPanelOpen} />} />
          <Route path="bot/:id/run/:runId" element={<TracePage />} />
          <Route path="bot/:id/context" element={<ContextPage />} />
          <Route path="group/:id" element={<GroupPage />} />
          <Route path="project/:id" element={<ProjectPage onNewAgent={(pid) => setNewBot(pid)} />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="computer" element={<ComputerPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="connect" element={<ConnectPage />} />
          <Route path="connect/openrouter" element={<OpenRouterCallbackPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="cli" element={<CliApprovePage />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </main>
      <NewBotDialog open={newBot !== false} projectId={typeof newBot === "string" ? newBot : null} onClose={() => setNewBot(false)} />
      <NewProjectDialog open={newProject} onClose={() => setNewProject(false)} />
      <NewGroupDialog open={newGroup} onClose={() => setNewGroup(false)} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} onNewBot={() => setNewBot(true)} />
    </div>
  );
}
