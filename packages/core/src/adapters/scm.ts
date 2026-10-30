// SourceControl: where a project's code lives and where its pull requests go. GitHub first; GitLab
// and Bitbucket are more adapters behind the same interface. Pure: fetch and crypto are WebCrypto,
// so it runs in the Worker, the CLI and tests alike.
import type { CiCheck, Remark } from "../pipeline/types";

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
  /** GitHub's mergeability: null while it's computing (pipeline v2's watch keeps the last known state). */
  mergeable?: boolean | null;
  baseBranch?: string;
}

export type ScmEvent =
  | { type: "pr.closed"; repo: string; number: number; merged: boolean; mergeSha: string | null; headBranch: string }
  /** `association` is GitHub's author_association (OWNER, MEMBER, COLLABORATOR, CONTRIBUTOR, NONE…). */
  | { type: "pr.review"; repo: string; number: number; state: string; body: string; reviewer: string; association: string }
  | { type: "installation"; installationId: string; action: string; accountLogin: string }
  /**
   * Something on a PR changed that the v2 watch should read now: checks or statuses (by head sha,
   * plus the PR numbers GitHub attaches), a push, a review comment or a PR conversation comment.
   */
  | { type: "pr.poke"; repo: string; numbers: number[]; sha: string | null; reason: string };

export interface ReviewComment {
  path: string;
  line: number;
  side: "RIGHT" | "LEFT";
  body: string;
}

export interface SourceControl {
  provider: ScmProvider;
  /** Where the user installs or changes the app (picks repositories). */
  installUrl(state: string): string;
  installationAccount(installationId: string): Promise<{ login: string; type: string }>;
  /**
   * Proves the person finishing an install can see that installation: exchanges the OAuth code
   * GitHub sends with the install callback and checks the user's installations. False when OAuth
   * isn't configured, so an unproven installation id is never trusted.
   */
  verifyUserInstallation(code: string, installationId: string): Promise<boolean>;
  listRepos(installationId: string): Promise<Repo[]>;
  /**
   * A short-lived installation token. With `repo` ("owner/name") it reaches only that repository,
   * with contents and pull requests write; without, only metadata (listing repositories).
   */
  accessToken(installationId: string, repo?: string): Promise<{ token: string; expiresAt: number }>;
  openPullRequest(input: { installationId: string; repo: string; head: string; base: string; title: string; body: string }): Promise<PullRequest>;
  getPullRequest(installationId: string, repo: string, number: number): Promise<PullRequest>;
  comment(installationId: string, repo: string, number: number, body: string): Promise<void>;
  // ---------------------------------------------------------------- pipeline v2 (02 §5-6)
  /** The open PR for a head branch, if one exists (the idempotent PR step looks first). */
  findPullRequest(installationId: string, repo: string, head: string): Promise<PullRequest | null>;
  /** A unified diff between two refs (`base...head`), cut at `maxBytes`. */
  compare(installationId: string, repo: string, base: string, head: string, maxBytes?: number): Promise<string>;
  /** A file's text at a ref, or null (the PR template). */
  readFile(installationId: string, repo: string, path: string, ref?: string): Promise<string | null>;
  /** Check runs and commit statuses for a sha; `required` from the base branch's protection when readable. */
  getChecks(installationId: string, repo: string, sha: string, base?: string): Promise<CiCheck[]>;
  /** The last lines of a failed check's log (an Actions job), else the check's own summary. */
  getFailedLogTail(installationId: string, repo: string, checkRunId: number, lines?: number): Promise<string>;
  /** Reviews, review comments and conversation comments since a time (ms), oldest first. */
  listRemarks(installationId: string, repo: string, pr: number, since: number): Promise<Remark[]>;
  submitReview(installationId: string, repo: string, pr: number, review: { event: "COMMENT" | "REQUEST_CHANGES" | "APPROVE"; body: string; comments: ReviewComment[]; commitId?: string }): Promise<{ id: number }>;
  merge(installationId: string, repo: string, pr: number, opts: { method: "squash" | "merge" | "rebase"; sha: string; title?: string; message?: string }): Promise<{ merged: boolean; sha?: string; message?: string }>;
  /** A cheap "anything new?" over the PR and its head's checks: equal fingerprints mean nothing to read. */
  watchFingerprint(installationId: string, repo: string, pr: number): Promise<string>;
  verifyWebhook(signature: string | null, rawBody: string): Promise<boolean>;
  parseWebhook(event: string | null, payload: any): ScmEvent | null;
}
