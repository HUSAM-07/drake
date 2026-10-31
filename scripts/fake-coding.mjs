// TEST FIXTURE: fake GitHub (a GitHub App's API, backed by real bare git repos), fake Cloudflare
// (Workers for Platforms with the assets upload flow, plus token verification) and fake Vercel,
// for scripts/e2e.mjs's coding-agent checks. Mounted by fake-openrouter.mjs under /github, /cf and
// /vercel. Never used in production.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const INSTALLATION = "777";
const REPO = "acme/todo";
const CF_TOKEN = "cf-test-token";
const USER_CF_TOKEN = "cf-user-token";
const USER_CF_ACCOUNT = "0123456789abcdef0123456789abcdef";
const VERCEL_TOKEN = "vercel-test-token";

const gitRoot = process.env.FAKE_GIT_ROOT ?? mkdtempSync(join(tmpdir(), "fake-github-"));
const bare = join(gitRoot, "acme", "todo.git");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A bare repo with one commit on main: a static site. */
function seedRepo() {
  mkdirSync(join(gitRoot, "acme"), { recursive: true });
  execFileSync("git", ["init", "--quiet", "--bare", "--initial-branch=main", bare]);
  const work = mkdtempSync(join(tmpdir(), "fake-github-seed-"));
  git(work, "init", "--quiet", "--initial-branch=main");
  writeFileSync(join(work, "index.html"), "<!doctype html><title>Todo</title><h1>Todo</h1>\n");
  writeFileSync(join(work, "README.md"), "# todo\n\nA tiny static todo app.\n");
  git(work, "add", "-A");
  git(work, "-c", "user.name=seed", "-c", "user.email=seed@example.com", "commit", "--quiet", "-m", "init");
  git(work, "push", "--quiet", bare, "main");
}
seedRepo();

const appPublicKey = process.env.FAKE_GITHUB_APP_KEY_FILE ? crypto.createPublicKey(readFileSync(process.env.FAKE_GITHUB_APP_KEY_FILE, "utf8")) : null;
const tokens = new Set();
/** Installation tokens and what each was scoped to: { repositories, permissions } (asserted by e2e). */
const tokenScopes = [];
/** OAuth codes handed out by the install page, and the user tokens they become. */
const oauthUsers = new Map();
const pulls = [];
const comments = [];
/** Pipeline v2: reviews posted on PRs, check runs per head sha, Actions logs by job id. */
const reviews = [];
const checkRuns = new Map();
const jobLogs = new Map();
const cfScripts = new Map();
const cfSessions = new Map();
const cfAssets = new Map();

function verifyAppJwt(auth) {
  const m = /^Bearer (.+)\.(.+)\.(.+)$/.exec(auth ?? "");
  if (!m || !appPublicKey) return false;
  const ok = crypto.verify("RSA-SHA256", Buffer.from(`${m[1]}.${m[2]}`), appPublicKey, Buffer.from(m[3], "base64url"));
  const claims = JSON.parse(Buffer.from(m[2], "base64url").toString());
  return ok && claims.exp > Date.now() / 1000 && claims.iss === "4242";
}

/** A PR's head follows its branch (pushes move it), as on GitHub. */
function refresh(p) {
  if (p.state !== "open") return p;
  try {
    p.headSha = git(bare, "rev-parse", `refs/heads/${p.head}`);
  } catch {}
  return p;
}
const prOut = (p) => ({ number: p.number, html_url: `https://github.example/${REPO}/pull/${p.number}`, state: p.state, merged: p.merged, merged_at: p.merged ? new Date().toISOString() : null, merge_commit_sha: p.mergeSha ?? null, mergeable: p.state === "open" ? true : null, mergeable_state: "clean", updated_at: new Date(p.updatedAt ?? 0).toISOString(), head: { ref: p.head, sha: refresh(p).headSha }, base: { ref: p.base }, title: p.title, body: p.body });
const iso = (t) => new Date(t).toISOString();

async function hmac(secret, body) {
  return `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;
}

export async function handleCoding(req, url, raw, json, rawOut) {
  const auth = req.headers.authorization;
  // ------------------------------------------------------------ GitHub
  // The install page: GitHub sends the browser back with the installation id and the state.
  if (/^\/githubweb\/apps\/[^/]+\/installations\/new$/.test(url.pathname)) {
    // "Request user authorization during installation": GitHub adds an OAuth code for the installer.
    const code = `oauth_${crypto.randomBytes(6).toString("hex")}`;
    oauthUsers.set(code, { installations: [Number(INSTALLATION)] });
    const back = `${process.env.FAKE_SHIPWITH_URL ?? "http://127.0.0.1:8797"}/api/github/callback?installation_id=${INSTALLATION}&setup_action=install&code=${code}&state=${encodeURIComponent(url.searchParams.get("state") ?? "")}`;
    return rawOut(302, "text/plain", "", { location: back });
  }
  // The OAuth code exchange (web host): the app's client id + secret and a code from the install page.
  if (url.pathname === "/githubweb/login/oauth/access_token" && req.method === "POST") {
    const b = JSON.parse(raw || "{}");
    const user = oauthUsers.get(b.code);
    if (b.client_id !== "Iv-test-client" || !String(b.client_secret ?? "").startsWith("test-client-secret") || !user) return json(200, { error: "bad_verification_code" });
    oauthUsers.delete(b.code);
    const access = `ghu_fake_${crypto.randomBytes(6).toString("hex")}`;
    oauthUsers.set(access, user);
    return json(200, { access_token: access, token_type: "bearer" });
  }
  if (url.pathname.startsWith("/github/")) {
    const path = url.pathname.slice("/github".length);
    // Test control: an OAuth code for a user who can see these installations (e2e forges callbacks with it).
    if (path === "/__oauth-code" && req.method === "POST") {
      const code = `oauth_${crypto.randomBytes(6).toString("hex")}`;
      oauthUsers.set(code, { installations: JSON.parse(raw || "{}").installations ?? [] });
      return json(200, { code });
    }
    if (path.startsWith("/user/installations")) {
      const user = oauthUsers.get((auth ?? "").replace(/^token /, ""));
      if (!user) return json(401, { message: "Bad credentials" });
      return json(200, { total_count: user.installations.length, installations: user.installations.map((id) => ({ id })) });
    }
    if (path === "/__tokens") return json(200, tokenScopes);
    if (path === `/app/installations/${INSTALLATION}`) return verifyAppJwt(auth) ? json(200, { id: Number(INSTALLATION), account: { login: "acme", type: "Organization" } }) : json(401, { message: "Bad credentials" });
    if (path === `/app/installations/${INSTALLATION}/access_tokens` && req.method === "POST") {
      if (!verifyAppJwt(auth)) return json(401, { message: "A JSON web token could not be decoded" });
      const t = `ghs_fake_${crypto.randomBytes(6).toString("hex")}`;
      tokens.add(t);
      const scope = JSON.parse(raw || "{}");
      tokenScopes.push({ repositories: scope.repositories ?? null, permissions: scope.permissions ?? null });
      return json(201, { token: t, expires_at: new Date(Date.now() + 3600e3).toISOString() });
    }
    const asInstallation = tokens.has((auth ?? "").replace(/^token /, ""));
    if (path.startsWith("/installation/repositories")) {
      if (!asInstallation) return json(401, { message: "Bad credentials" });
      return json(200, { total_count: 1, repositories: [{ full_name: REPO, default_branch: "main", private: false, html_url: `https://github.example/${REPO}`, clone_url: `file://${bare}` }] });
    }
    // ---------------------------------------------------------- pipeline v2: reviews, checks, merge, compare
    const v2 = /^\/repos\/acme\/todo\/(.+)$/.exec(path)?.[1] ?? "";
    if (v2 && !/^pulls(\/\d+)?$/.test(v2) && !/^issues\/\d+\/comments$/.test(v2) && !asInstallation) return json(401, { message: "Bad credentials" });
    if (v2 === "pulls" && req.method === "GET") {
      const head = url.searchParams.get("head")?.replace(/^acme:/, "");
      return json(200, pulls.filter((p) => p.state === "open" && (!head || p.head === head)).map(prOut));
    }
    let m2 = /^pulls\/(\d+)\/reviews$/.exec(v2);
    if (m2) {
      const n = Number(m2[1]);
      if (req.method === "POST") {
        const b = JSON.parse(raw);
        // As on GitHub: the app that opened a PR can't request changes on it.
        if (b.event === "REQUEST_CHANGES") return json(422, { message: "Review Can not request changes on your own pull request" });
        const r = { id: 9000 + reviews.length, number: n, event: b.event, body: b.body, comments: b.comments ?? [], commit_id: b.commit_id ?? null, at: Date.now() };
        reviews.push(r);
        return json(200, { id: r.id });
      }
      return json(200, reviews.filter((r) => r.number === n).map((r) => ({ id: r.id, state: r.event === "APPROVE" ? "APPROVED" : "COMMENTED", body: r.body, user: { login: "shipwith-test[bot]", type: "Bot" }, author_association: "NONE", submitted_at: iso(r.at) })));
    }
    if (/^pulls\/\d+\/comments$/.test(v2)) return json(200, []);
    m2 = /^pulls\/(\d+)\/merge$/.exec(v2);
    if (m2 && req.method === "PUT") {
      const p = refresh(pulls.find((x) => x.number === Number(m2[1])));
      const b = JSON.parse(raw);
      if (!p || p.state !== "open") return json(405, { message: "Pull Request is not mergeable" });
      if (b.sha && b.sha !== p.headSha) return json(409, { message: "Head branch was modified. Review and try the merge again." });
      git(bare, "update-ref", "refs/heads/main", p.headSha);
      Object.assign(p, { state: "closed", merged: true, mergeSha: p.headSha });
      return json(200, { merged: true, sha: p.headSha, message: "Pull Request successfully merged" });
    }
    m2 = /^compare\/(.+)$/.exec(v2);
    if (m2) {
      const [base, head] = decodeURIComponent(m2[1]).split("...");
      try {
        return rawOut(200, "text/plain", git(bare, "diff", `${base}...${head}`) + "\n");
      } catch (err) {
        return json(404, { message: `No common ancestor: ${err.message.split("\n")[0]}` });
      }
    }
    if (v2.startsWith("contents/")) return json(404, { message: "Not Found" });
    m2 = /^commits\/(\w+)\/check-runs$/.exec(v2);
    if (m2) return json(200, { total_count: (checkRuns.get(m2[1]) ?? []).length, check_runs: checkRuns.get(m2[1]) ?? [] });
    if (/^commits\/\w+\/status$/.test(v2)) return json(200, { state: "pending", statuses: [] });
    if (/^branches\/[^/]+\/protection\/required_status_checks$/.test(v2)) return json(404, { message: "Branch not protected" });
    m2 = /^actions\/jobs\/(\d+)\/logs$/.exec(v2);
    if (m2) return jobLogs.has(Number(m2[1])) ? rawOut(200, "text/plain", jobLogs.get(Number(m2[1]))) : json(404, { message: "Not Found" });
    m2 = /^check-runs\/(\d+)$/.exec(v2);
    if (m2) return json(200, { id: Number(m2[1]), output: { title: "CI", summary: "" } });
    // Test control: set the check runs GitHub reports for a sha (a failing one carries a job log).
    if (path === "/__checks" && req.method === "POST") {
      const b = JSON.parse(raw);
      const runs = (b.runs ?? []).map((r, i) => {
        const id = 7000 + checkRuns.size * 10 + i;
        if (r.log) jobLogs.set(id, r.log);
        return { id, name: r.name, status: r.status ?? "completed", conclusion: r.conclusion ?? null, html_url: `https://ci.example/runs/${id}`, started_at: iso(Date.now() + i) };
      });
      checkRuns.set(b.sha, runs);
      return json(200, { runs });
    }

    const pr = /^\/repos\/acme\/todo\/pulls(?:\/(\d+))?$/.exec(path);
    if (pr) {
      if (!asInstallation) return json(401, { message: "Bad credentials" });
      if (req.method === "POST") {
        const b = JSON.parse(raw);
        let headSha;
        try {
          headSha = git(bare, "rev-parse", `refs/heads/${b.head}`);
        } catch {
          return json(422, { message: `No commits between main and ${b.head}` });
        }
        const p = { number: pulls.length + 1, head: b.head, base: b.base, title: b.title, body: b.body, headSha, state: "open", merged: false, updatedAt: Date.now() };
        pulls.push(p);
        return json(201, prOut(p));
      }
      const p = pulls.find((x) => x.number === Number(pr[1]));
      return p ? json(200, prOut(p)) : json(404, { message: "Not Found" });
    }
    const cm = /^\/repos\/acme\/todo\/issues\/(\d+)\/comments$/.exec(path);
    if (cm && req.method === "POST") {
      if (!asInstallation) return json(401, { message: "Bad credentials" });
      comments.push({ number: Number(cm[1]), body: JSON.parse(raw).body, at: Date.now() });
      return json(201, { id: comments.length });
    }
    if (cm) {
      if (!asInstallation) return json(401, { message: "Bad credentials" });
      return json(200, comments.map((c, i) => ({ ...c, id: i + 1 })).filter((c) => c.number === Number(cm[1])).map((c) => ({ id: c.id, body: c.body, user: { login: "shipwith-test[bot]", type: "Bot" }, author_association: "NONE", created_at: iso(c.at ?? 0) })));
    }
    // Test control: merge (or close) a PR and deliver the signed webhook to shipwith.
    // Test control: deliver any signed webhook (installation removed, a PR review…) to shipwith.
    if (path === "/__hook" && req.method === "POST") {
      const b = JSON.parse(raw);
      const payload = JSON.stringify({ installation: { id: Number(INSTALLATION), account: { login: "acme" } }, repository: { full_name: REPO }, ...b.payload });
      const headers = { "content-type": "application/json", "x-github-event": b.event, "x-hub-signature-256": await hmac(b.secret, payload) };
      if (b.delivery) headers["x-github-delivery"] = b.delivery;
      const res = await fetch(b.hookUrl, { method: "POST", headers, body: payload });
      return json(200, { delivered: res.status, body: await res.json().catch(() => null) });
    }
    if (path === "/__close" && req.method === "POST") {
      const b = JSON.parse(raw);
      const p = pulls.find((x) => x.number === b.number);
      if (!p) return json(404, { error: "no such pr" });
      p.state = "closed";
      if (b.merge) {
        p.headSha = git(bare, "rev-parse", `refs/heads/${p.head}`);
        git(bare, "update-ref", "refs/heads/main", p.headSha);
        p.merged = true;
        p.mergeSha = p.headSha;
      }
      const payload = JSON.stringify({ action: "closed", pull_request: prOut(p), repository: { full_name: REPO }, installation: { id: Number(INSTALLATION) } });
      const res = await fetch(b.hookUrl, { method: "POST", headers: { "content-type": "application/json", "x-github-event": "pull_request", "x-hub-signature-256": await hmac(b.secret, payload) }, body: payload });
      return json(200, { delivered: res.status });
    }
    if (path === "/__state") return json(200, { pulls, comments, reviews, main: git(bare, "rev-parse", "refs/heads/main"), branches: git(bare, "branch", "--format=%(refname:short)").split("\n"), gitRoot });
    if (path.startsWith("/__show/")) {
      // /__show/<ref>/<file>: a file's content at a ref in the bare repo.
      const [, ref, ...file] = path.slice(1).split("/");
      try {
        return json(200, { content: git(bare, "show", `${decodeURIComponent(ref)}:${file.join("/")}`) });
      } catch {
        return json(404, { content: null });
      }
    }
    return json(404, { message: "Not Found" });
  }

  // ------------------------------------------------------------ Cloudflare
  if (url.pathname.startsWith("/cf/")) {
    const path = url.pathname.slice("/cf".length);
    const bearer = (auth ?? "").replace(/^Bearer /, "");
    const ok = (result) => json(200, { success: true, errors: [], result });
    if (path === `/accounts/${USER_CF_ACCOUNT}/tokens/verify` || path === "/user/tokens/verify") return bearer === USER_CF_TOKEN ? ok({ status: "active" }) : json(401, { success: false, errors: [{ message: "Invalid API Token" }] });
    if (path === `/accounts/${USER_CF_ACCOUNT}`) return bearer === USER_CF_TOKEN ? ok({ name: "Acme's Cloudflare" }) : json(403, { success: false, errors: [{ message: "Forbidden" }] });
    const sess = /^\/accounts\/[^/]+\/workers\/dispatch\/namespaces\/shipwith-apps\/scripts\/([^/]+)\/assets-upload-session$/.exec(path);
    if (sess && req.method === "POST") {
      if (bearer !== CF_TOKEN) return json(403, { success: false, errors: [{ message: "Authentication error" }] });
      const manifest = JSON.parse(raw).manifest;
      const jwt = `session-${crypto.randomBytes(4).toString("hex")}`;
      cfSessions.set(jwt, manifest);
      const missing = Object.values(manifest).map((m) => m.hash).filter((h) => !cfAssets.has(h));
      return ok({ jwt, buckets: missing.length ? [missing] : [] });
    }
    if (/^\/accounts\/[^/]+\/workers\/assets\/upload$/.test(path) && req.method === "POST") {
      if (!cfSessions.has(bearer)) return json(401, { success: false, errors: [{ message: "Invalid upload session" }] });
      const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
      for (const [hash, file] of form.entries()) cfAssets.set(hash, { base64: await file.text(), type: file.type });
      return ok({ jwt: `complete-${bearer}` });
    }
    const script = /^\/accounts\/[^/]+\/workers\/dispatch\/namespaces\/shipwith-apps\/scripts\/([^/]+)$/.exec(path);
    if (script) {
      if (bearer !== CF_TOKEN) return json(403, { success: false, errors: [{ message: "Authentication error" }] });
      if (req.method === "DELETE") {
        cfScripts.delete(script[1]);
        return ok(null);
      }
      if (req.method === "PUT") {
        const form = await new Response(raw, { headers: { "content-type": req.headers["content-type"] } }).formData();
        const metadata = JSON.parse(await form.get("metadata").text());
        // As on Cloudflare: the upload's completion token, or the session's own jwt when nothing needed uploading.
        const jwt = metadata.assets?.jwt ?? "";
        const manifest = jwt.startsWith("complete-") ? cfSessions.get(jwt.slice("complete-".length)) : cfSessions.get(jwt) ?? null;
        if (metadata.assets && !manifest) return json(400, { success: false, errors: [{ message: "Invalid assets completion token" }] });
        cfScripts.set(script[1], { metadata, manifest, modules: [...form.keys()].filter((k) => k !== "metadata"), at: Date.now() });
        return ok({ id: script[1] });
      }
    }
    if (path === "/__scripts") return json(200, Object.fromEntries(cfScripts));
    const app = /^\/__apps\/([^/]+)(\/.*)?$/.exec(path);
    if (app) {
      const s = cfScripts.get(app[1]);
      if (!s) return json(404, { error: "no such app" });
      const p = !app[2] || app[2] === "/" ? "/index.html" : app[2];
      const entry = s.manifest?.[p] ?? s.manifest?.["/index.html"];
      const asset = entry && cfAssets.get(entry.hash);
      if (!asset) return json(404, { error: "no such asset" });
      const html = Buffer.from(asset.base64, "base64").toString();
      return rawOut(200, asset.type || "text/html", html);
    }
    return json(404, { success: false, errors: [{ message: `No route ${path}` }] });
  }

  // ------------------------------------------------------------ Vercel
  if (url.pathname.startsWith("/vercel/")) {
    const path = url.pathname.slice("/vercel".length);
    if (path === "/v2/user") return auth === `Bearer ${VERCEL_TOKEN}` ? json(200, { user: { username: "acme-vercel" } }) : json(403, { error: { message: "Not authorized" } });
    return json(404, { error: { message: "Not found" } });
  }
  return null;
}
