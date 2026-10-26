// GitHub as a GitHub App: the user installs it on the repositories they pick (like Claude Code's
// GitHub app). We act as the installation with short-lived tokens minted from an RS256 app JWT, so
// no user token is stored. Webhooks (pull_request, installation) are HMAC-SHA256 signed.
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
});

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

  async function call<T>(path: string, auth: string, init: RequestInit = {}): Promise<T> {
    const res = await f(`${api}${path}`, {
      signal: AbortSignal.timeout(30_000),
      ...init,
      headers: { authorization: auth, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "shipwith", "content-type": "application/json", ...(init.headers ?? {}) },
    });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    if (!res.ok) throw new GitHubError(body?.message ? `GitHub: ${body.message}` : `GitHub ${path} failed (${res.status})`, res.status);
    return body as T;
  }

  const asApp = async () => `Bearer ${await appJwt(cfg.appId, cfg.privateKey)}`;

  /** Least privilege: a repo's token can write its contents and PRs; an unscoped one only reads metadata. */
  async function accessToken(installationId: string, repo?: string) {
    const key = `${installationId}:${repo ?? "*"}`;
    const cached = tokens.get(key);
    if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached;
    const body = repo
      ? { repositories: [repo.split("/").pop()], permissions: { contents: "write", pull_requests: "write", metadata: "read" } }
      : { permissions: { metadata: "read" } };
    const r = await call<{ token: string; expires_at: string }>(`/app/installations/${installationId}/access_tokens`, await asApp(), { method: "POST", body: JSON.stringify(body) });
    const t = { token: r.token, expiresAt: Date.parse(r.expires_at) || Date.now() + 3_600_000 };
    tokens.set(key, t);
    return t;
  }
  /** A call as the installation; a revoked cached token (app reinstalled…) gets one fresh retry. */
  async function asInstallationCall<T>(installationId: string, path: string, init: RequestInit = {}, repo?: string): Promise<T> {
    const key = `${installationId}:${repo ?? "*"}`;
    try {
      return await call<T>(path, `token ${(await accessToken(installationId, repo)).token}`, init);
    } catch (err) {
      if ((err as GitHubError).status !== 401 || !tokens.has(key)) throw err;
      tokens.delete(key);
      return call<T>(path, `token ${(await accessToken(installationId, repo)).token}`, init);
    }
  }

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
      if ((event === "installation" || event === "installation_repositories") && p?.installation) {
        return { type: "installation", installationId: String(p.installation.id), action: p.action ?? "", accountLogin: p.installation.account?.login ?? "" };
      }
      return null;
    },
  };
}
