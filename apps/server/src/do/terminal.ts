// Terminals on the computer, for the person who owns it (Computer page → Terminal).
//
// The Computer DO owns each shell, not the socket: a reload or a dropped connection reattaches to
// the same shell and replays its recent output. Typing counts as activity for the computer's sleep
// timer. A terminal nobody has typed in for the sleep window is closed, and so is every terminal
// when the computer goes to sleep.
//
// Wire protocol. Browser → computer: JSON text frames, {type:"input",data} and {type:"resize",cols,rows}.
// Computer → browser: binary frames are terminal output; JSON text frames are {type:"ready",session},
// {type:"exit",code} and {type:"error",message}.

/** A running shell: what it needs from whoever started it. */
export interface TerminalProcess {
  input(data: string): void;
  resize(cols: number, rows: number): void;
  close(): void;
}

/** Starts a shell that reports output and its exit through the callbacks. */
export type SpawnTerminal = (size: { cols: number; rows: number }, onOutput: (bytes: Uint8Array) => void, onExit: (code: number) => void) => Promise<TerminalProcess>;

/** Per account (every browser tab and device shares them). */
export const MAX_TERMINALS = 2;
/** Output kept for replay on reattach. */
const REPLAY_BYTES = 256 * 1024;

interface Session {
  id: string;
  proc: TerminalProcess | null;
  replay: Uint8Array[];
  replayBytes: number;
  sockets: Set<WebSocket>;
  lastInput: number;
}

const clampSize = (n: unknown, fallback: number) => Math.min(500, Math.max(2, Math.floor(Number(n)) || fallback));

export class Terminals {
  private sessions = new Map<string, Session>();
  private sweeper: ReturnType<typeof setInterval> | null = null;

  constructor(
    private spawn: SpawnTerminal,
    private onInput: () => void,
    private idleMs: () => number,
  ) {}

  /** Accepts a terminal socket: reattaches to `?session=` if it's still open, else starts a shell. */
  async connect(url: URL): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const size = { cols: clampSize(url.searchParams.get("cols"), 80), rows: clampSize(url.searchParams.get("rows"), 24) };
    try {
      const session = this.sessions.get(url.searchParams.get("session") ?? "") ?? (await this.open(size));
      this.attach(session, server, size);
    } catch (err) {
      server.send(JSON.stringify({ type: "error", message: (err as Error).message }));
      server.close(1011, "terminal unavailable");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  /** Closes every terminal (the computer is going to sleep). */
  closeAll(reason: string): void {
    for (const s of [...this.sessions.values()]) this.end(s, reason);
  }

  private async open(size: { cols: number; rows: number }): Promise<Session> {
    if (this.sessions.size >= MAX_TERMINALS) {
      // Make room by closing a terminal no one is looking at; refuse if both are in use.
      const idle = [...this.sessions.values()].filter((s) => s.sockets.size === 0).sort((a, b) => a.lastInput - b.lastInput)[0];
      if (!idle) throw new Error(`${MAX_TERMINALS} terminals are already open on this computer. Close one first.`);
      this.end(idle, "Closed to make room for a new terminal.");
    }
    const session: Session = { id: crypto.randomUUID(), proc: null, replay: [], replayBytes: 0, sockets: new Set(), lastInput: Date.now() };
    this.sessions.set(session.id, session);
    try {
      session.proc = await this.spawn(
        size,
        (bytes) => this.output(session, bytes),
        (code) => this.exited(session, code),
      );
    } catch (err) {
      this.sessions.delete(session.id);
      throw err;
    }
    this.sweep();
    return session;
  }

  private attach(session: Session, ws: WebSocket, size: { cols: number; rows: number }): void {
    session.sockets.add(ws);
    ws.send(JSON.stringify({ type: "ready", session: session.id }));
    for (const chunk of session.replay) ws.send(chunk);
    session.proc?.resize(size.cols, size.rows);
    ws.addEventListener("message", (e) => {
      if (typeof e.data !== "string") return;
      let msg: { type?: string; data?: unknown; cols?: unknown; rows?: unknown };
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.type === "input" && typeof msg.data === "string") {
        session.lastInput = Date.now();
        this.onInput();
        session.proc?.input(msg.data);
      } else if (msg.type === "resize") session.proc?.resize(clampSize(msg.cols, 80), clampSize(msg.rows, 24));
    });
    const detach = () => session.sockets.delete(ws);
    ws.addEventListener("close", detach);
    ws.addEventListener("error", detach);
  }

  private output(session: Session, bytes: Uint8Array): void {
    session.replay.push(bytes);
    session.replayBytes += bytes.byteLength;
    while (session.replayBytes > REPLAY_BYTES && session.replay.length > 1) session.replayBytes -= session.replay.shift()!.byteLength;
    for (const ws of session.sockets) {
      try {
        ws.send(bytes);
      } catch {
        session.sockets.delete(ws);
      }
    }
  }

  private exited(session: Session, code: number): void {
    if (!this.sessions.has(session.id)) return;
    this.sessions.delete(session.id);
    for (const ws of session.sockets) {
      try {
        ws.send(JSON.stringify({ type: "exit", code }));
        ws.close(1000, "exited");
      } catch {
        // already gone
      }
    }
  }

  private end(session: Session, reason: string): void {
    this.output(session, new TextEncoder().encode(`\r\n\x1b[2m[${reason}]\x1b[0m\r\n`));
    session.proc?.close();
    this.exited(session, -1);
  }

  /** While any terminal is open, close the ones nobody has typed in for the idle window. */
  private sweep(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => {
      const cutoff = Date.now() - this.idleMs();
      for (const s of [...this.sessions.values()]) if (s.lastInput < cutoff) this.end(s, "Closed after a while without typing.");
      if (this.sessions.size === 0 && this.sweeper) {
        clearInterval(this.sweeper);
        this.sweeper = null;
      }
    }, 60_000);
  }
}
