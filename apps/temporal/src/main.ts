// shipwith Temporal process: a Temporal worker (task queue "drake-runs") plus a small
// authenticated HTTP bridge, because Cloudflare Workers can't speak Temporal's gRPC.
//
//   POST /runs                  {runId, botId, accountId}   → start workflow (id = runId)
//   POST /runs/:id/signal       {type, payload}             → approval signal
//   POST /runs/:id/cancel                                    → cancel
//   POST /runs/:id/status                                    → {status}
//   GET  /health
import http from "node:http";
import { fileURLToPath } from "node:url";
import { Client, Connection, WorkflowIdReusePolicy } from "@temporalio/client";
import { NativeConnection, Worker } from "@temporalio/worker";
import * as activities from "./activities";

const TASK_QUEUE = process.env.TEMPORAL_TASK_QUEUE ?? "drake-runs";
const address = process.env.TEMPORAL_ADDRESS ?? "127.0.0.1:7233";
const namespace = process.env.TEMPORAL_NAMESPACE ?? "default";
const apiKey = process.env.TEMPORAL_API_KEY; // Temporal Cloud
const bridgeToken = process.env.BRIDGE_TOKEN ?? process.env.INTERNAL_SECRET ?? "";
const port = Number(process.env.PORT ?? 8080);

const STATUS_MAP: Record<string, string> = {
  RUNNING: "running",
  COMPLETED: "complete",
  FAILED: "errored",
  TIMED_OUT: "errored",
  CANCELLED: "terminated",
  TERMINATED: "terminated",
  CONTINUED_AS_NEW: "running",
};

async function main() {
  const tls = apiKey ? {} : undefined;
  const nativeConn = await NativeConnection.connect({ address, tls, apiKey });
  const worker = await Worker.create({
    connection: nativeConn,
    namespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: fileURLToPath(new URL("./workflows.js", import.meta.url)),
    activities,
  });

  const connection = await Connection.connect({ address, tls, apiKey });
  const client = new Client({ connection, namespace });

  const server = http.createServer(async (req, res) => {
    const send = (code: number, body: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url ?? "/", "http://bridge");
      if (url.pathname === "/health") return send(200, { ok: true, taskQueue: TASK_QUEUE, namespace });
      if ((req.headers.authorization ?? "") !== `Bearer ${bridgeToken}` || !bridgeToken) return send(401, { error: "unauthorized" });
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};

      if (req.method === "POST" && url.pathname === "/runs") {
        await client.workflow.start("agentRun", {
          taskQueue: TASK_QUEUE,
          workflowId: body.runId,
          workflowIdReusePolicy: WorkflowIdReusePolicy.REJECT_DUPLICATE,
          args: [{ runId: body.runId, botId: body.botId, accountId: body.accountId, maxIterations: Number(process.env.MAX_ITERATIONS ?? 24) }],
        });
        return send(202, { ok: true });
      }
      const m = url.pathname.match(/^\/runs\/([^/]+)\/(signal|cancel|status)$/);
      if (req.method === "POST" && m) {
        const handle = client.workflow.getHandle(decodeURIComponent(m[1]));
        if (m[2] === "signal") {
          await handle.signal("approval", { type: body.type, payload: body.payload });
          return send(200, { ok: true });
        }
        if (m[2] === "cancel") {
          await handle.cancel();
          return send(200, { ok: true });
        }
        const d = await handle.describe();
        return send(200, { status: STATUS_MAP[d.status.name] ?? "unknown" });
      }
      return send(404, { error: "not_found" });
    } catch (err) {
      console.error(err);
      return send(500, { error: (err as Error).message });
    }
  });
  server.listen(port, () => console.log(`shipwith temporal bridge on :${port} → ${address}/${namespace} queue=${TASK_QUEUE}`));

  await worker.run();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
