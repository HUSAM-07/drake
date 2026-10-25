// SourceControl: where a project's code lives and where its pull requests go. GitHub first; GitLab
// and Bitbucket are more adapters behind the same interface. Pure: fetch and crypto are WebCrypto,
// so it runs in the Worker, the CLI and tests alike.

export type ScmProvider = "github";

export interface Repo {
  provider: ScmProvider;
  /** owner/name */
  fullName: string;
  defaultBranch: string;
  private: boolean;
  installationId: string;
  htmlUrl: string;
  cloneUrl: string;
}

export interface PullRequest {
  number: number;
  url: string;
  state: "open" | "closed";
  merged: boolean;
  headBranch: string;
  headSha: string;
  mergeSha: string | null;
}

export type ScmEvent =
  | { type: "pr.closed"; repo: string; number: number; merged: boolean; mergeSha: string | null; headBranch: string }
  | { type: "pr.review"; repo: string; number: number; state: string; body: string }
  | { type: "installation"; installationId: string; action: string; accountLogin: string };

export interface SourceControl {
  provider: ScmProvider;
  /** Where the user installs or changes the app (picks repositories). */
  installUrl(state: string): string;
  installationAccount(installationId: string): Promise<{ login: string; type: string }>;
  listRepos(installationId: string): Promise<Repo[]>;
  /** A short-lived token that can clone and push to the installation's repos. */
  accessToken(installationId: string): Promise<{ token: string; expiresAt: number }>;
  /** The URL git clones and pushes with, carrying the token. */
  authedCloneUrl(repo: Pick<Repo, "cloneUrl">, token: string): string;
  openPullRequest(input: { installationId: string; repo: string; head: string; base: string; title: string; body: string }): Promise<PullRequest>;
  getPullRequest(installationId: string, repo: string, number: number): Promise<PullRequest>;
  comment(installationId: string, repo: string, number: number, body: string): Promise<void>;
  verifyWebhook(signature: string | null, rawBody: string): Promise<boolean>;
  parseWebhook(event: string | null, payload: any): ScmEvent | null;
}
