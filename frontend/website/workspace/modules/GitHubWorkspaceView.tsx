import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input } from "@max/ui";

import {
  fetchLiveGitHubSnapshot,
  type GitHubLiveSnapshot,
} from "@/workspace/services/github-integration.service";
import type { WorkspaceIntegrationsConfig } from "@/workspace/types/workspace.types";

export interface GitHubWorkspaceViewProps {
  integrations: WorkspaceIntegrationsConfig;
  onSaveIntegrations: (next: WorkspaceIntegrationsConfig) => Promise<void>;
  onBackToDashboard: () => void;
}

/**
 * Real GitHub integration module: fetches live public GitHub data strictly when
 * configured by the user. Displays zero fabricated repository statistics.
 */
export function GitHubWorkspaceView({
  integrations,
  onSaveIntegrations,
  onBackToDashboard,
}: GitHubWorkspaceViewProps) {
  const [username, setUsername] = useState(integrations.githubUsername ?? "");
  const [repo, setRepo] = useState(integrations.githubRepo ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<GitHubLiveSnapshot | null>(null);

  const handleConnectAndSync = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser) {
      setError("Enter a GitHub username to fetch real repositories.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const live = await fetchLiveGitHubSnapshot(cleanUser, repo.trim() || undefined);
      setSnapshot(live);
      await onSaveIntegrations({
        githubUsername: cleanUser,
        githubRepo: repo.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query GitHub API.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          ← Back to Dashboard
        </button>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
          GitHub Integration
        </h1>
        <p className="text-xs text-muted-foreground">
          Connect your GitHub username (and optional <code>owner/repo</code>) to inspect live
          repositories, open issues, and recent activity. Nothing is fabricated or mocked.
        </p>
      </div>

      <form
        onSubmit={handleConnectAndSync}
        className="grid gap-3 rounded-xl border border-border bg-card p-5 shadow-card sm:grid-cols-5"
      >
        <Input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="GitHub username (e.g. octocat)"
          className="sm:col-span-2"
          disabled={loading}
        />
        <Input
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="Optional repo (owner/repo)"
          className="sm:col-span-2"
          disabled={loading}
        />
        <Button type="submit" disabled={loading || !username.trim()}>
          {loading ? "Syncing…" : snapshot ? "Refresh GitHub" : "Connect & Sync"}
        </Button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {!snapshot ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
          GitHub integration is unconfigured. Enter a GitHub username above and click{" "}
          <strong>Connect &amp; Sync</strong> to load real repositories and issues.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card">
            <div className="flex items-center gap-3">
              {snapshot.avatarUrl && (
                <img
                  src={snapshot.avatarUrl}
                  alt={snapshot.username}
                  className="h-10 w-10 rounded-full border border-border"
                />
              )}
              <div>
                <a
                  href={snapshot.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm font-semibold text-foreground hover:underline"
                >
                  @{snapshot.username}
                </a>
                <div className="text-xs text-muted-foreground">
                  {snapshot.publicReposCount} public repositories · {snapshot.recentEventsCount}{" "}
                  recent public events
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {snapshot.repos.map((r) => (
              <a
                key={r.id}
                href={r.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-border bg-card p-4 shadow-card transition-colors hover:border-primary/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{r.fullName}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">★ {r.stars}</span>
                </div>
                {r.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{r.description}</p>
                )}
                <div className="mt-2 flex items-center gap-3 text-[11px] text-muted-foreground">
                  {r.language && <span>{r.language}</span>}
                  <span>{r.openIssues} open issues</span>
                </div>
              </a>
            ))}
          </div>

          {snapshot.issues.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Open issues in {repo}
              </h2>
              <div className="divide-y divide-border">
                {snapshot.issues.map((issue) => (
                  <a
                    key={issue.id}
                    href={issue.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2 py-2 text-xs hover:text-primary"
                  >
                    <span className="truncate text-foreground">
                      #{issue.number} {issue.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-emerald-400">{issue.state}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

