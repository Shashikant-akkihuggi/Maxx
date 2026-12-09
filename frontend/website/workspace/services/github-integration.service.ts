export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  openIssues: number;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubIssueSummary {
  id: number;
  number: number;
  title: string;
  state: string;
  htmlUrl: string;
  createdAt: string;
}

export interface GitHubLiveSnapshot {
  username: string;
  avatarUrl: string | null;
  profileUrl: string;
  publicReposCount: number;
  repos: GitHubRepoSummary[];
  issues: GitHubIssueSummary[];
  recentEventsCount: number;
}

/**
 * Fetches live public GitHub data when the user configures a GitHub username
 * (and optional `owner/repo`). Never invents or simulates repository statistics.
 */
export async function fetchLiveGitHubSnapshot(
  username: string,
  repoSlug?: string,
): Promise<GitHubLiveSnapshot> {
  const cleanUser = username.trim();
  if (!cleanUser) {
    throw new Error("Enter a valid GitHub username first.");
  }

  const headers = { Accept: "application/vnd.github+json" };
  const [userRes, reposRes, eventsRes] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(cleanUser)}`, { headers }),
    fetch(
      `https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?sort=updated&per_page=8`,
      { headers },
    ),
    fetch(
      `https://api.github.com/users/${encodeURIComponent(cleanUser)}/events/public?per_page=10`,
      { headers },
    ),
  ]);

  if (!userRes.ok) {
    if (userRes.status === 404) throw new Error(`GitHub user "${cleanUser}" was not found.`);
    if (userRes.status === 403) throw new Error("GitHub public API rate limit reached. Try again shortly.");
    throw new Error(`GitHub API error (${userRes.status}).`);
  }

  const userJson = (await userRes.json()) as {
    login: string;
    avatar_url?: string;
    html_url: string;
    public_repos?: number;
  };
  const reposJson = reposRes.ok
    ? ((await reposRes.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        description: string | null;
        language: string | null;
        stargazers_count: number;
        open_issues_count: number;
        updated_at: string;
        html_url: string;
      }>)
    : [];
  const eventsJson = eventsRes.ok ? ((await eventsRes.json()) as unknown[]) : [];

  let issues: GitHubIssueSummary[] = [];
  const cleanRepo = repoSlug?.trim();
  if (cleanRepo && cleanRepo.includes("/")) {
    const issueRes = await fetch(
      `https://api.github.com/repos/${cleanRepo}/issues?state=open&per_page=8`,
      { headers },
    );
    if (issueRes.ok) {
      const issueRaw = (await issueRes.json()) as Array<{
        id: number;
        number: number;
        title: string;
        state: string;
        html_url: string;
        created_at: string;
      }>;
      issues = issueRaw.map((i) => ({
        id: i.id,
        number: i.number,
        title: i.title,
        state: i.state,
        htmlUrl: i.html_url,
        createdAt: i.created_at,
      }));
    }
  }

  return {
    username: userJson.login,
    avatarUrl: userJson.avatar_url ?? null,
    profileUrl: userJson.html_url,
    publicReposCount: userJson.public_repos ?? reposJson.length,
    repos: reposJson.map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      description: r.description,
      language: r.language,
      stars: r.stargazers_count,
      openIssues: r.open_issues_count,
      updatedAt: r.updated_at,
      htmlUrl: r.html_url,
    })),
    issues,
    recentEventsCount: Array.isArray(eventsJson) ? eventsJson.length : 0,
  };
}

