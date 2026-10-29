// What survives on the always-on computer, and how a start decides whether /workspace has to
// come back from the R2 backup.
//
// The container's disk is ephemeral: Cloudflare can restart it at any time (host restarts, OOM,
// the inactivity backstop) without telling the Durable Object, and a snapshot can be days old.
// So timestamps can't say whether the disk is current. Instead every backup writes a generation
// number into /workspace before archiving it, and the Computer records that number once the
// upload has landed. On every start the disk's number is compared with the recorded one.

/** Written into /workspace by each backup, so the archive carries its own generation. */
export const WORKSPACE_GENERATION_FILE = "/workspace/.shipwith/generation";

/** Folders that a command can rebuild (dependency installs and build caches): left out of backups. */
export const BACKUP_EXCLUDES = ["node_modules", ".venv", "venv", "__pycache__", ".cache", ".next", ".turbo", ".pnpm-store"];

export function parseGeneration(text: string | null | undefined): number | null {
  const n = Number(String(text ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Why /workspace has to be restored on this start, or null when the disk is current.
 * `disk`: the generation on the disk (null when the file is missing); `backedUp`: the newest
 * generation known to be safely in R2 (0 before the first one). A disk ahead of the last backup
 * (a backup that failed after stamping it) is newer than R2, so it's kept.
 */
export function restoreReason(disk: number | null, backedUp: number): "missing" | "stale" | null {
  if (backedUp <= 0) return null;
  if (disk == null) return "missing";
  return disk < backedUp ? "stale" : null;
}
