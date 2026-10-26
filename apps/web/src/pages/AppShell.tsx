import { Menu, WifiOff } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, type Location } from "react-router-dom";
import { BotPanel } from "../components/BotPanel";
import { ChatView } from "../components/Chat";
import { CommandPalette, NewBotDialog, NewGroupDialog } from "../components/Dialogs";
import { Sidebar } from "../components/Sidebar";
import { NewProjectDialog, ProjectPage } from "./ProjectPage";
import { Thinking } from "../components/ui";
import { morphSpring } from "../lib/motion";
import { api, ApiError, getToken, setToken } from "../lib/api";
import { actions, disconnect, useStore } from "../lib/store";
import { MD, useMediaQuery } from "../lib/useMediaQuery";
import { CliApprovePage, ComputerPage, GroupPage, InboxPage, OpenRouterCallbackPage, SkillsPage } from "./AppPages";
import { SECTIONS, SettingsModal, type SectionId } from "../components/settings/SettingsModal";
import { APPS, type AppId } from "../components/settings/Marketplace";
import { ContextPage } from "./ContextPage";
import { TracePage } from "./TracePage";

function BotRoute({ panelOpen, setPanelOpen, onStartGroup }: { panelOpen: boolean; setPanelOpen: (v: boolean) => void; onStartGroup: (botIds: string[]) => void }) {
  const { id = "" } = useParams();
  const bot = useStore((s) => s.bots[id]);
  const location = useLocation();
  // A just-created agent opens with its editor (Create a new bot, Marketplace teammates).
  useEffect(() => {
    if ((location.state as { edit?: boolean } | null)?.edit) setPanelOpen(true);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bot) return <Navigate to="/app" replace />;
  return (
    <>
      <ChatView bot={bot} panelOpen={panelOpen} onTogglePanel={() => setPanelOpen(!panelOpen)} onStartGroup={() => onStartGroup([bot.id])} />
      <AnimatePresence>
        {panelOpen && <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-30 bg-overlay xl:hidden" onClick={() => setPanelOpen(false)} />}
        {panelOpen && (
          <motion.div
            key="panel"
            initial={{ opacity: 0, x: 40, scaleX: 0.86, filter: "blur(12px)" }}
            animate={{ opacity: 1, x: 0, scaleX: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
            exit={{ opacity: 0, x: 40, scaleX: 0.9, filter: "blur(10px)" }}
            transition={morphSpring}
            style={{ originX: 1 }}
            className="fixed inset-y-0 right-0 z-30 w-full max-w-[400px] pt-[calc(env(safe-area-inset-top)+0.625rem)] pr-[calc(env(safe-area-inset-right)+0.625rem)] pb-[calc(env(safe-area-inset-bottom)+0.625rem)] pl-2.5 xl:static xl:z-auto xl:w-[380px] xl:p-0"
          >
            <BotPanel bot={bot} onClose={() => setPanelOpen(false)} initialTab={(location.state as { edit?: boolean } | null)?.edit ? "Profile" : "Overview"} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function Home() {
  const bots = useStore((s) => Object.values(s.bots));
  const first = bots.filter((b) => !b.hidden).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.createdAt - b.createdAt)[0];
  return first ? <Navigate to={`/app/bot/${first.id}`} replace /> : <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Create your first bot with the + button.</div>;
}

export function AppShell() {
  const [ready, setReady] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [drawer, setDrawer] = useState(false);
  // false = closed; true = no project; a string = create the bot in that project.
  const [newBot, setNewBot] = useState<boolean | string>(false);
  const [newProject, setNewProject] = useState(false);
  // null = closed; otherwise the agents already picked.
  const [newGroup, setNewGroup] = useState<string[] | null>(null);
  const [palette, setPalette] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const desktop = useMediaQuery(MD);
  const navigate = useNavigate();
  const location = useLocation();
  const firstBot = useStore((s) => Object.values(s.bots).filter((b) => !b.hidden).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.createdAt - b.createdAt)[0]?.id);

  // Settings is a modal over the page you came from: remember that page, and keep showing it.
  const inSettings = /^\/app\/settings(\/|$)/.test(location.pathname);
  const lastPage = useRef<Location | null>(null);
  if (!inSettings && !/^\/app\/connect\/?$/.test(location.pathname)) lastPage.current = location;
  const background: Location = inSettings ? (lastPage.current ?? { pathname: firstBot ? `/app/bot/${firstBot}` : "/app/inbox", search: "", hash: "", state: null, key: "settings-bg" }) : location;
  const [, , , rawSection, rawApp] = location.pathname.split("/");
  // Back from linking Google / Apple to this account: /app/settings#provider=…
  const section: SectionId = SECTIONS.includes(rawSection as SectionId) ? (rawSection as SectionId) : /provider=|error=/.test(location.hash) ? "profile" : "general";
  const app = APPS.some((a) => a.id === rawApp) ? (rawApp as AppId) : null;
  const closeSettings = () => {
    if ((location.state as { fromApp?: boolean } | null)?.fromApp) navigate(-1);
    else navigate(background.pathname + background.search, { replace: true });
  };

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
    const onUnauthorized = () => {
      setToken(null);
      navigate("/login", { replace: true });
    };
    // Only a rejected token signs you out. Offline or a server hiccup keeps you signed in and
    // retries, so the installed app can open without a connection.
    let booted = false;
    const start = () => {
      if (booted) return;
      setUnreachable(false);
      actions
        .boot()
        .then(() => {
          booted = true;
          setReady(true);
        })
        .catch((err) => (err instanceof ApiError && (err.status === 401 || err.status === 403) ? onUnauthorized() : setUnreachable(true)));
    };
    start();
    window.addEventListener("shipwith:unauthorized", onUnauthorized);
    window.addEventListener("shipwith:retry", start);
    window.addEventListener("online", start);
    return () => {
      window.removeEventListener("shipwith:unauthorized", onUnauthorized);
      window.removeEventListener("shipwith:retry", start);
      window.removeEventListener("online", start);
    };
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

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  if (!ready) {
    return (
      <div className="wallpaper flex h-full items-center justify-center px-6">
        {unreachable ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <WifiOff size={22} className="text-muted-foreground" />
            <div>
              <div className="text-[17px] font-semibold">Can't reach shipwith</div>
              <div className="mt-1 text-[14px] text-muted-foreground">Your bots keep working. This reconnects when you're back online.</div>
            </div>
            <button className="btn btn-glass h-10 px-5" onClick={() => window.dispatchEvent(new Event("shipwith:retry"))}>
              Try again
            </button>
          </div>
        ) : (
          <Thinking label="Waking your bots" />
        )}
      </div>
    );
  }

  return (
    <div className="wallpaper safe-area flex h-full overflow-hidden">
      {/* A drawer below md: off-screen and inert until opened, so focus and screen readers skip it. */}
      <div
        className={`fixed inset-y-0 left-0 z-40 w-[min(312px,calc(100vw-3rem))] pt-[calc(env(safe-area-inset-top)+0.625rem)] pr-2.5 pb-[calc(env(safe-area-inset-bottom)+0.625rem)] pl-[calc(env(safe-area-inset-left)+0.625rem)] transition-transform duration-500 ease-out md:static md:w-[272px] md:translate-x-0 lg:w-[288px] md:p-0 ${drawer ? "translate-x-0" : "-translate-x-[105%]"}`}
        inert={!desktop && !drawer}
      >
        <Sidebar onNewGroup={() => setNewGroup([])} onNewProject={() => setNewProject(true)} onLogout={logout} onNavigate={() => setDrawer(false)} />
      </div>
      <AnimatePresence>
        {drawer && <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-30 bg-overlay md:hidden" onClick={() => setDrawer(false)} />}
      </AnimatePresence>
      <button className="btn btn-glass btn-icon fixed top-[calc(env(safe-area-inset-top)+0.75rem)] left-[calc(env(safe-area-inset-left)+0.75rem)] z-30 h-11 w-11 md:hidden" onClick={() => setDrawer(true)} aria-label="Open sidebar" aria-expanded={drawer}>
        <Menu size={19} />
      </button>
      {/* `*:min-w-0` lets every page shrink below its content's width instead of overflowing on phones. */}
      <main className="relative flex min-w-0 flex-1 bg-background *:min-w-0">
        <Routes location={background}>
          <Route index element={<Home />} />
          <Route path="bot/:id" element={<BotRoute panelOpen={panelOpen} setPanelOpen={setPanelOpen} onStartGroup={setNewGroup} />} />
          <Route path="bot/:id/run/:runId" element={<TracePage />} />
          <Route path="bot/:id/context" element={<ContextPage />} />
          <Route path="group/:id" element={<GroupPage />} />
          <Route path="project/:id" element={<ProjectPage onNewAgent={(pid) => setNewBot(pid)} />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="computer" element={<ComputerPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="connect" element={<Navigate to={`/app/settings/marketplace${location.search}`} replace state={{ fromApp: location.key !== "default" }} />} />
          <Route path="connect/openrouter" element={<OpenRouterCallbackPage />} />
          <Route path="cli" element={<CliApprovePage />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </main>
      <NewBotDialog open={newBot !== false} projectId={typeof newBot === "string" ? newBot : null} onClose={() => setNewBot(false)} />
      <NewProjectDialog open={newProject} onClose={() => setNewProject(false)} />
      <NewGroupDialog open={newGroup !== null} preselect={newGroup ?? []} onClose={() => setNewGroup(null)} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} onNewBot={() => setNewBot(true)} />
      {inSettings && <SettingsModal section={section} app={app} onClose={closeSettings} />}
    </div>
  );
}
