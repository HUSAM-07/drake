// GitHub as a GitHub App: the user installs it on the repositories they pick (like Claude Code's
// GitHub app). We act as the installation with short-lived tokens minted from an RS256 app JWT, so
// no user token is stored. Webhooks (pull_request, installation) are HMAC-SHA256 signed.
import type { CiCheck, CiStatus, Remark } from "../../pipeline/types";
import type { PullRequest, Repo, ScmEvent, SourceControl } from "../scm";

export interface GitHubAppConfig {
  appId: string;
  /** The app's slug, for the install URL (github.com/apps/<slug>). */
  slug: string;
  /** The app private key as GitHub hands it out (PKCS#1 "RSA PRIVATE KEY" or PKCS#8 PEM). */
  privateKey: string;
  webhookSecret: string;
  /** API base; tests point it at a fake. */
  apiBase?: string;
  /** Web base for the install URL and the OAuth code exchange. */
  webBase?: string;
  /** The app's OAuth client, for proving an install belongs to the user finishing it. */
  clientId?: string;
  clientSecret?: string;
  fetch?: typeof fetch;
}

const b64url = (bytes: Uint8Array | string) => {
  const s = typeof bytes === "string" ? btoa(unescape(encodeURIComponent(bytes))) : btoa(String.fromCharCode(...bytes));
  return s.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
};

function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

function derLength(n: number): number[] {
  if (n < 0x80) return [n];
  const out: number[] = [];
  while (n > 0) {
    out.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | out.length, ...out];
}

const der = (tag: number, body: Uint8Array): Uint8Array<ArrayBuffer> => Uint8Array.from([tag, ...derLength(body.length), ...body]);

/** Wraps a PKCS#1 RSA key in a PKCS#8 envelope (WebCrypto only imports PKCS#8). */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array<ArrayBuffer> {
  const version = Uint8Array.from([0x02, 0x01, 0x00]);
  // SEQUENCE { OID 1.2.840.113549.1.1.1 rsaEncryption, NULL }
  const algorithm = Uint8Array.from([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const key = der(0x04, pkcs1);
  return der(0x30, Uint8Array.from([...version, ...algorithm, ...key]));
}

export async function appJwt(appId: string, privateKeyPem: string, now = Date.now()): Promise<string> {
  const raw = pemBytes(privateKeyPem);
  const pkcs8 = /BEGIN RSA PRIVATE KEY/.test(privateKeyPem) ? pkcs1ToPkcs8(raw) : raw;
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000) - 60;
  const data = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iat, exp: iat + 540, iss: appId }))}`;
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data)));
  return `${data}.${b64url(sig)}`;
}

export async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const toPr = (p: any): PullRequest => ({
  number: p.number,
  url: p.html_url,
  state: p.state === "closed" ? "closed" : "open",
  merged: !!p.merged || !!p.merged_at,
  headBranch: p.head?.ref ?? "",
  headSha: p.head?.sha ?? "",
  mergeSha: p.merge_commit_sha ?? null,
  mergeable: typeof p.mergeable === "boolean" ? p.mergeable : null,
  ...(p.base?.ref ? { baseBranch: p.base.ref } : {}),
});

/** A check run's state as the watch reads it. */
function runStatus(r: { status?: string; conclusion?: string | null }): CiStatus {
  if (r.status !== "completed") return "pending";
  switch (r.conclusion) {
    case "success":
    case "neutral":
      return "success";
    case "skipped":
      return "skipped";
    case "cancelled":
      return "cancelled";
    case "action_required":
      return "action_required";
    default:
      return "failure";
  }
}

const statusState = (s: string): CiStatus => (s === "success" ? "success" : s === "pending" ? "pending" : "failure");
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);
const isBot = (u: any) => u?.type === "Bot" || /\[bot\]$/.test(u?.login ?? "");

async function shortHash(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function github(cfg: GitHubAppConfig): SourceControl {
  const api = (cfg.apiBase ?? "https://api.github.com").replace(/\/$/, "");
  const web = (cfg.webBase ?? "https://github.com").replace(/\/$/, "");
  const f = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const tokens = new Map<string, { token: string; expiresAt: number }>();

  async function raw(path: string, auth: string, init: RequestInit = {}): Promise<Response> {
    return f(`${api}${path}`, {
      signal: AbortSignal.timeout(30_000),
      ...init,
      headers: { authorization: auth, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "shipwith", "content-type": "application/json", ...(init.headers ?? {}) },
    });
  }

  async function call<T>(path: string, auth: string, init: RequestInit = {}): Promise<T> {
    const res = await raw(path, auth, init);
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (!res.ok) throw new GitHubError(body?.message ? `GitHub: ${body.message}` : `GitHub ${path} failed (${res.status})`, res.status);
    return body as T;
  }

  const asApp = async () => `Bearer ${await appJwt(cfg.appId, cfg.privateKey)}`;

  /**
   * Least privilege: a repo's token can write its contents and PRs; an unscoped one only reads
   * metadata. The "ci" scope (pipeline v2's watch) only reads checks, Actions logs and statuses, and
   * is its own token so an installation without those permissions still opens PRs.
   */
  async function accessToken(installationId: string, repo?: string, scope: "write" | "ci" = "write") {
    const key = `${installationId}:${repo ?? "*"}${scope === "ci" ? ":ci" : ""}`;
    const cached = tokens.get(key);
    if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached;
    const body = !repo
      ? { permissions: { metadata: "read" } }
      : scope === "ci"
        ? { repositories: [repo.split("/").pop()], permissions: { checks: "read", actions: "read", statuses: "read", pull_requests: "read", metadata: "read" } }
        : { repositories: [repo.split("/").pop()], permissions: { contents: "write", pull_requests: "write", metadata: "read" } };
    const r = await call<{ token: string; expires_at: string }>(`/app/installations/${installationId}/access_tokens`, await asApp(), { method: "POST", body: JSON.stringify(body) });
    const t = { token: r.token, expiresAt: Date.parse(r.expires_at) || Date.now() + 3_600_000 };
    tokens.set(key, t);
    return t;
  }
  /** A call as the installation; a revoked cached token (app reinstalled…) gets one fresh retry. */
  async function asInstallationCall<T>(installationId: string, path: string, init: RequestInit = {}, repo?: string, scope: "write" | "ci" = "write"): Promise<T> {
    const key = `${installationId}:${repo ?? "*"}${scope === "ci" ? ":ci" : ""}`;
    try {
      return await call<T>(path, `token ${(await accessToken(installationId, repo, scope)).token}`, init);
    } catch (err) {
      if ((err as GitHubError).status !== 401 || !tokens.has(key)) throw err;
      tokens.delete(key);
      return call<T>(path, `token ${(await accessToken(installationId, repo, scope)).token}`, init);
    }
  }

  /** A text body (a diff, a raw file, a job log) as the installation; null on 404. */
  async function asInstallationText(installationId: string, repo: string, path: string, accept: string, scope: "write" | "ci" = "write"): Promise<string | null> {
    const res = await raw(path, `token ${(await accessToken(installationId, repo, scope)).token}`, { headers: { accept } });
    if (res.status === 404) return null;
    if (!res.ok) throw new GitHubError(`GitHub ${path} failed (${res.status})`, res.status);
    return res.text();
  }

  const ci = <T>(inst: string, repo: string, path: string) => asInstallationCall<T>(inst, path, {}, repo, "ci");

  return {
    provider: "github",
    installUrl: (state) => `${web}/apps/${cfg.slug}/installations/new?state=${encodeURIComponent(state)}`,

    async installationAccount(installationId) {
      const r = await call<{ account: { login: string; type: string } }>(`/app/installations/${installationId}`, await asApp());
      return { login: r.account.login, type: r.account.type };
    },

    async verifyUserInstallation(code, installationId) {
      if (!cfg.clientId || !cfg.clientSecret || !code) return false;
      const res = await f(`${web}/login/oauth/access_token`, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: { accept: "application/json", "content-type": "application/json", "user-agent": "shipwith" },
        body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code }),
      });
      const tok = (await res.json().catch(() => null)) as { access_token?: string } | null;
      if (!res.ok || !tok?.access_token) return false;
      // The user's own token proves which installations they can see; it's used once and dropped.
      for (let page = 1; page <= 10; page++) {
        const r = await call<{ installations: { id: number }[]; total_count: number }>(`/user/installations?per_page=100&page=${page}`, `token ${tok.access_token}`);
        if (r.installations.some((i) => String(i.id) === installationId)) return true;
        if (r.installations.length < 100) break;
      }
      return false;
    },

    async listRepos(installationId) {
      const repos: Repo[] = [];
      for (let page = 1; page <= 10; page++) {
        const r = await asInstallationCall<{ repositories: any[]; total_count: number }>(installationId, `/installation/repositories?per_page=100&page=${page}`);
        for (const x of r.repositories) {
          repos.push({ provider: "github", fullName: x.full_name, defaultBranch: x.default_branch ?? "main", private: !!x.private, installationId, htmlUrl: x.html_url, cloneUrl: x.clone_url });
        }
        if (repos.length >= r.total_count || r.repositories.length < 100) break;
      }
      return repos;
    },

    accessToken,

    async openPullRequest({ installationId, repo, head, base, title, body }) {
      return toPr(await asInstallationCall(installationId, `/repos/${repo}/pulls`, { method: "POST", body: JSON.stringify({ title, head, base, body, maintainer_can_modify: true }) }, repo));
    },

    async getPullRequest(installationId, repo, number) {
      return toPr(await asInstallationCall(installationId, `/repos/${repo}/pulls/${number}`, {}, repo));
    },

    async comment(installationId, repo, number, body) {
      await asInstallationCall(installationId, `/repos/${repo}/issues/${number}/comments`, { method: "POST", body: JSON.stringify({ body }) }, repo);
    },

    async findPullRequest(installationId, repo, head) {
      const owner = repo.split("/")[0];
      const list = await asInstallationCall<any[]>(installationId, `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${head}`)}&per_page=5`, {}, repo);
      const pr = (list ?? []).find((p) => p.head?.ref === head);
      return pr ? toPr(pr) : null;
    },

    async compare(installationId, repo, base, head, maxBytes = 2_000_000) {
      const text = await asInstallationText(installationId, repo, `/repos/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`, "application/vnd.github.diff");
      return (text ?? "").slice(0, maxBytes);
    },

    async readFile(installationId, repo, path, ref) {
      const q = ref ? `?ref=${encodeURIComponent(ref)}` : "";
      return asInstallationText(installationId, repo, `/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}${q}`, "application/vnd.github.raw");
    },

    async getChecks(installationId, repo, sha, base) {
      const [runs, status, required] = await Promise.all([
        ci<{ check_runs: any[] }>(installationId, repo, `/repos/${repo}/commits/${sha}/check-runs?per_page=100`),
        ci<{ statuses: any[] }>(installationId, repo, `/repos/${repo}/commits/${sha}/status`).catch(() => ({ statuses: [] })),
        // Branch protection needs admin read on some plans; without it, no check is "required".
        base
          ? ci<{ contexts?: string[]; checks?: { context: string }[] }>(installationId, repo, `/repos/${repo}/branches/${encodeURIComponent(base)}/protection/required_status_checks`)
              .then((r) => new Set([...(r.contexts ?? []), ...(r.checks ?? []).map((c) => c.context)]))
              .catch(() => new Set<string>())
          : Promise.resolve(new Set<string>()),
      ]);
      // A re-run check has several runs with one name: the newest wins.
      const byName = new Map<string, CiCheck>();
      for (const r of [...(runs.check_runs ?? [])].sort((a, b) => ms(a.started_at) - ms(b.started_at))) {
        byName.set(r.name, { id: r.id, name: r.name, required: required.has(r.name), status: runStatus(r), url: r.html_url ?? "" });
      }
      for (const st of status.statuses ?? []) {
        if (!byName.has(st.context)) byName.set(st.context, { name: st.context, required: required.has(st.context), status: statusState(st.state), url: st.target_url ?? "" });
      }
      return [...byName.values()];
    },

    async getFailedLogTail(installationId, repo, checkRunId, lines = 200) {
      // An Actions check run's id is its job's id; the log endpoint redirects to the text.
      const log = await asInstallationText(installationId, repo, `/repos/${repo}/actions/jobs/${checkRunId}/logs`, "application/vnd.github+json", "ci").catch(() => null);
      if (log) return log.split("\n").slice(-lines).join("\n");
      const run = await ci<any>(installationId, repo, `/repos/${repo}/check-runs/${checkRunId}`).catch(() => null);
      return [run?.output?.title, run?.output?.summary, run?.output?.text].filter(Boolean).join("\n\n").split("\n").slice(-lines).join("\n");
    },

    async listRemarks(installationId, repo, pr, since) {
      const iso = new Date(Math.max(0, since)).toISOString();
      const [reviews, comments, issue] = await Promise.all([
        asInstallationCall<any[]>(installationId, `/repos/${repo}/pulls/${pr}/reviews?per_page=100`, {}, repo),
        asInstallationCall<any[]>(installationId, `/repos/${repo}/pulls/${pr}/comments?per_page=100&since=${encodeURIComponent(iso)}`, {}, repo),
        asInstallationCall<any[]>(installationId, `/repos/${repo}/issues/${pr}/comments?per_page=100&since=${encodeURIComponent(iso)}`, {}, repo),
      ]);
      const out: Remark[] = [
        ...(reviews ?? []).filter((r) => r.state !== "PENDING").map((r): Remark => ({ id: `rv${r.id}`, kind: "review", author: r.user?.login ?? "", association: r.author_association ?? "NONE", body: r.body ?? "", at: ms(r.submitted_at), state: r.state, ...(isBot(r.user) ? { bot: true } : {}) })),
        ...(comments ?? []).map((c): Remark => ({ id: `rc${c.id}`, kind: "review_comment", author: c.user?.login ?? "", association: c.author_association ?? "NONE", body: c.body ?? "", at: ms(c.created_at), ...(c.path ? { path: c.path } : {}), ...((c.line ?? c.original_line) ? { line: c.line ?? c.original_line } : {}), ...(isBot(c.user) ? { bot: true } : {}) })),
        ...(issue ?? []).map((c): Remark => ({ id: `ic${c.id}`, kind: "issue_comment", author: c.user?.login ?? "", association: c.author_association ?? "NONE", body: c.body ?? "", at: ms(c.created_at), ...(isBot(c.user) ? { bot: true } : {}) })),
      ];
      return out.filter((r) => r.at >= since).sort((a, b) => a.at - b.at);
    },

    async submitReview(installationId, repo, pr, review) {
      const r = await asInstallationCall<{ id: number }>(
        installationId,
        `/repos/${repo}/pulls/${pr}/reviews`,
        { method: "POST", body: JSON.stringify({ event: review.event, body: review.body, comments: review.comments, ...(review.commitId ? { commit_id: review.commitId } : {}) }) },
        repo,
      );
      return { id: r.id };
    },

    async merge(installationId, repo, pr, opts) {
      try {
        const r = await asInstallationCall<{ merged: boolean; sha?: string; message?: string }>(
          installationId,
          `/repos/${repo}/pulls/${pr}/merge`,
          { method: "PUT", body: JSON.stringify({ merge_method: opts.method, sha: opts.sha, ...(opts.title ? { commit_title: opts.title } : {}), ...(opts.message !== undefined ? { commit_message: opts.message } : {}) }) },
          repo,
        );
        return { merged: !!r.merged, ...(r.sha ? { sha: r.sha } : {}), ...(r.message ? { message: r.message } : {}) };
      } catch (err) {
        // Not mergeable (405), the head moved (409), checks required (405): an answer, not an error.
        const status = (err as GitHubError).status;
        if (status === 405 || status === 409 || status === 422) return { merged: false, message: (err as Error).message.replace(/^GitHub: /, "") };
        throw err;
      }
    },

    async watchFingerprint(installationId, repo, pr) {
      const p = await asInstallationCall<any>(installationId, `/repos/${repo}/pulls/${pr}`, {}, repo);
      const runs = await ci<{ check_runs: any[] }>(installationId, repo, `/repos/${repo}/commits/${p.head?.sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] }));
      const checks = (runs.check_runs ?? []).map((r) => `${r.name}:${r.status}:${r.conclusion ?? ""}`).sort().join(",");
      return shortHash(`${p.updated_at}|${p.head?.sha}|${p.mergeable_state}|${p.state}|${checks}`);
    },

    async verifyWebhook(signature, rawBody) {
      if (!signature?.startsWith("sha256=") || !cfg.webhookSecret) return false;
      const expected = `sha256=${await hmacHex(cfg.webhookSecret, rawBody)}`;
      if (expected.length !== signature.length) return false;
      let diff = 0;
      for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
      return diff === 0;
    },

    parseWebhook(event, p): ScmEvent | null {
      if (event === "pull_request" && p?.action === "closed") {
        return { type: "pr.closed", repo: p.repository?.full_name, number: p.pull_request?.number, merged: !!p.pull_request?.merged, mergeSha: p.pull_request?.merge_commit_sha ?? null, headBranch: p.pull_request?.head?.ref ?? "" };
      }
      if (event === "pull_request_review" && p?.action === "submitted") {
        return {
          type: "pr.review",
          repo: p.repository?.full_name,
          number: p.pull_request?.number,
          state: p.review?.state ?? "",
          body: p.review?.body ?? "",
          reviewer: p.review?.user?.login ?? "",
          association: p.review?.author_association ?? "NONE",
        };
      }
      // Pipeline v2's watch: anything that may change a PR's checks, head or conversation.
      const repo = p?.repository?.full_name ?? "";
      const nums = (list: any[] | undefined) => (list ?? []).map((x) => Number(x?.number)).filter((n) => Number.isInteger(n));
      if (event === "check_run" && p?.action === "completed") return { type: "pr.poke", repo, numbers: nums(p.check_run?.pull_requests), sha: p.check_run?.head_sha ?? null, reason: "check_run" };
      if (event === "check_suite" && p?.action === "completed") return { type: "pr.poke", repo, numbers: nums(p.check_suite?.pull_requests), sha: p.check_suite?.head_sha ?? null, reason: "check_suite" };
      if (event === "workflow_run" && p?.action === "completed") return { type: "pr.poke", repo, numbers: nums(p.workflow_run?.pull_requests), sha: p.workflow_run?.head_sha ?? null, reason: "workflow_run" };
      if (event === "status" && p?.sha) return { type: "pr.poke", repo, numbers: [], sha: p.sha, reason: "status" };
      if (event === "pull_request" && ["synchronize", "ready_for_review", "reopened"].includes(p?.action)) return { type: "pr.poke", repo, numbers: nums([p.pull_request]), sha: p.pull_request?.head?.sha ?? null, reason: `pull_request.${p.action}` };
      if (event === "pull_request_review_comment" && (p?.action === "created" || p?.action === "edited")) return { type: "pr.poke", repo, numbers: nums([p.pull_request]), sha: null, reason: "review_comment" };
      if (event === "issue_comment" && p?.issue?.pull_request && (p?.action === "created" || p?.action === "edited")) return { type: "pr.poke", repo, numbers: nums([p.issue]), sha: null, reason: "issue_comment" };
      if ((event === "installation" || event === "installation_repositories") && p?.installation) {
        return { type: "installation", installationId: String(p.installation.id), action: p.action ?? "", accountLogin: p.installation.account?.login ?? "" };
      }
      return null;
    },
  };
}
