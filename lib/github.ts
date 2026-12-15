// GitHub GraphQL client + fallback persona derivation.
//
// Public data only by default (server GITHUB_TOKEN). The profile endpoint
// also accepts an optional X-GitHub-Token header, used for that one call
// only so the user's private contributions count. That header token is
// never stored and never logged.

import type { DevProfile } from './types.js';
import { staticNarration } from './ai.js';

export const HANDLE_RE = /^[A-Za-z0-9-]{1,39}$/;

export function validateHandle(handle: string): boolean {
  return HANDLE_RE.test(handle);
}

export class GitHubNotFoundError extends Error {}
export class GitHubRateLimitError extends Error {}
export class GitHubUpstreamError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

/** The request to GitHub did not finish in time. Maps to HTTP 504. */
export class GitHubTimeoutError extends GitHubUpstreamError {
  constructor(message = 'GitHub took too long to respond.') {
    super(message, 504);
  }
}

const GITHUB_GRAPHQL = 'https://api.github.com/graphql';
const GITHUB_TIMEOUT_MS = Number(process.env.GITHUB_TIMEOUT_MS) || 8000;

interface GraphQLResponse<T> {
  data?: T;
  errors?: { type?: string; message: string }[];
}

export async function graphql<T>(
  query: string,
  variables: Record<string, unknown>,
  token: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(GITHUB_GRAPHQL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'dev-wrapped-backend',
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new GitHubTimeoutError();
    }
    throw new GitHubUpstreamError('Could not reach GitHub.', 502);
  }
  if (res.status === 403 || res.status === 429) {
    const body = await res.text().catch(() => '');
    if (/rate limit/i.test(body)) {
      throw new GitHubRateLimitError('GitHub rate limit reached. Try again in a few minutes.');
    }
    throw new GitHubUpstreamError(`GitHub API returned ${res.status}.`, 502);
  }
  if (!res.ok) {
    throw new GitHubUpstreamError(`GitHub API returned ${res.status}.`, 502);
  }
  let json: GraphQLResponse<T>;
  try {
    json = (await res.json()) as GraphQLResponse<T>;
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new GitHubTimeoutError();
    }
    throw new GitHubUpstreamError('GitHub returned an unreadable response.', 502);
  }
  if (json.errors?.length) {
    if (json.errors.some((e) => e.type === 'RATE_LIMITED')) {
      throw new GitHubRateLimitError('GitHub rate limit reached. Try again in a few minutes.');
    }
    // A missing user comes back as data.user = null plus a NOT_FOUND error.
    // Let the caller see the null and raise its own not-found.
    const real = json.errors.filter((e) => e.type !== 'NOT_FOUND');
    if (real.length > 0 || !json.data) {
      if (real.length === 0) throw new GitHubNotFoundError('GitHub resource not found.');
      throw new GitHubUpstreamError(real.map((e) => e.message).join('; '), 502);
    }
  }
  if (!json.data) {
    throw new GitHubUpstreamError('GitHub API returned no data.', 502);
  }
  return json.data;
}

// ---------------------------------------------------------------------------
// Persona derivation (deterministic, from commit signals only)
// ---------------------------------------------------------------------------

export interface PersonaSignals {
  /** Share of sampled commits made 22:00-05:00 UTC. */
  nightShare: number;
  /** Share of contributions that landed on Sat/Sun. */
  weekendShare: number;
  /** Busiest day divided by median active-day commits. */
  burstRatio: number;
  /** Commits on the busiest day. */
  busiestDay: number;
  /** Share of sampled commits made Mon-Fri 09:00-17:00 UTC. */
  weekdayDayShare: number;
}

export function derivePersona(s: PersonaSignals): string {
  if (s.nightShare >= 0.35) return 'Night Owl';
  if (s.weekendShare >= 0.4) return 'Weekend Warrior';
  if (s.burstRatio >= 3 && s.busiestDay >= 15) return 'Burst Coder';
  if (s.weekdayDayShare >= 0.6 && s.weekendShare <= 0.2) return '9-to-5er';
  return 'Steady Machine';
}

// ---------------------------------------------------------------------------
// Profile fetch
// ---------------------------------------------------------------------------

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const PALETTE = ['#F6339A', '#3DDC97', '#FF9F43', '#7AB8FF', '#D9FF4A', '#FF6EB1'];

function colorFor(handle: string): string {
  let h = 0;
  for (const ch of handle) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function initialsFor(name: string, handle: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1 && parts[0].length >= 2) return parts[0].slice(0, 2).toUpperCase();
  return handle.slice(0, 2).toUpperCase();
}

interface RepoNode {
  name: string;
  stargazerCount: number;
  forkCount: number;
  primaryLanguage: { name: string } | null;
}

interface ContributionDay {
  date: string;
  contributionCount: number;
}

interface UserData {
  user: {
    id: string;
    login: string;
    name: string | null;
    avatarUrl: string;
    bio: string | null;
    followers: { totalCount: number };
    following: { totalCount: number };
    repositories: { totalCount: number; nodes: RepoNode[] };
    contributionsCollection: {
      totalCommitContributions: number;
      totalIssueContributions: number;
      totalPullRequestContributions: number;
      totalPullRequestReviewContributions: number;
      contributionCalendar: {
        totalContributions: number;
        weeks: { contributionDays: ContributionDay[] }[];
      };
      commitContributionsByRepository: {
        repository: RepoNode & { id: string; owner: { login: string } };
        contributions: { totalCount: number };
      }[];
    };
  } | null;
}

const USER_QUERY = `
  query UserProfile($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      id
      login
      name
      avatarUrl
      bio
      followers { totalCount }
      following { totalCount }
      repositories(ownerAffiliations: OWNER, first: 100, orderBy: { field: STARGAZERS, direction: DESC }) {
        totalCount
        nodes { name stargazerCount forkCount primaryLanguage { name } }
      }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
        commitContributionsByRepository(maxRepositories: 100) {
          repository { id owner { login } name stargazerCount forkCount primaryLanguage { name } }
          contributions { totalCount }
        }
      }
    }
  }`;

const HISTORY_QUERY = `
  query RepoHistory($author: ID!, $owner: String!, $name: String!, $from: GitTimestamp!, $to: GitTimestamp!) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef {
        target {
          ... on Commit {
            history(first: 100, author: { id: $author }, since: $from, until: $to) {
              nodes { committedDate }
            }
          }
        }
      }
    }
  }`;

/** Fetch a user's 2026 profile from GitHub and shape it as a DevProfile. */
export async function fetchGitHubProfile(
  handle: string,
  token: string,
  year: number,
): Promise<DevProfile> {
  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;
  const data = await graphql<UserData>(USER_QUERY, { login: handle, from, to }, token);
  const user = data.user;
  if (!user) throw new GitHubNotFoundError(`No GitHub user named "${handle}".`);

  const cc = user.contributionsCollection;
  const days: ContributionDay[] = cc.contributionCalendar.weeks.flatMap(
    (w) => w.contributionDays,
  );
  // Restrict to the requested year (the calendar can spill a few days over).
  const yearDays = days.filter((d) => d.date.startsWith(String(year)));
  const sortedDays = [...yearDays].sort((a, b) => a.date.localeCompare(b.date));

  const commits = cc.totalCommitContributions;
  const prs = cc.totalPullRequestContributions;
  const issues = cc.totalIssueContributions;
  const totalContrib = cc.contributionCalendar.totalContributions;

  // Busiest day / month.
  let busiestDay = { date: '', n: 0 };
  for (const d of sortedDays) {
    if (d.contributionCount > busiestDay.n) busiestDay = { date: d.date, n: d.contributionCount };
  }
  const monthTotals = new Array<number>(12).fill(0);
  for (const d of sortedDays) {
    monthTotals[Number(d.date.slice(5, 7)) - 1] += d.contributionCount;
  }
  let busyMonthIdx = 0;
  for (let i = 1; i < 12; i++) {
    if (monthTotals[i] > monthTotals[busyMonthIdx]) busyMonthIdx = i;
  }

  // Longest streak and longest drought (consecutive days).
  let streak = 0;
  let drought = 0;
  let run = 0;
  let dry = 0;
  for (const d of sortedDays) {
    if (d.contributionCount > 0) {
      run += 1;
      streak = Math.max(streak, run);
      dry = 0;
    } else {
      dry += 1;
      drought = Math.max(drought, dry);
      run = 0;
    }
  }

  // Top repos by commit contributions; language share weighted the same way.
  const byRepo = [...cc.commitContributionsByRepository].sort(
    (a, b) => b.contributions.totalCount - a.contributions.totalCount,
  );
  const topRepos: [string, number][] = byRepo
    .slice(0, 5)
    .map((r) => [r.repository.name, r.contributions.totalCount]);
  const topRepo = topRepos[0]?.[0] ?? '';
  const topRepoCommits = topRepos[0]?.[1] ?? 0;

  const langTotals = new Map<string, number>();
  for (const r of byRepo) {
    const lang = r.repository.primaryLanguage?.name;
    if (lang) langTotals.set(lang, (langTotals.get(lang) ?? 0) + r.contributions.totalCount);
  }
  const langEntries = [...langTotals.entries()].sort((a, b) => b[1] - a[1]);
  const langSum = langEntries.reduce((s, [, n]) => s + n, 0) || 1;
  const topLangs: [string, number][] = langEntries
    .slice(0, 5)
    .map(([lang, n]) => [lang, Math.round((n / langSum) * 100)]);
  const topLang = topLangs[0]?.[0] ?? '';
  // Ghost language: the least-used language that is not the top one.
  const ghostLang =
    langEntries.length > 1 ? (langEntries[langEntries.length - 1]?.[0] ?? '') : '';

  // Stars and forks from owned repos.
  const owned = user.repositories.nodes;
  const stars = owned.reduce((s, r) => s + r.stargazerCount, 0);
  const starredRepo =
    [...owned].sort((a, b) => b.stargazerCount - a.stargazerCount)[0]?.name ?? '';
  const topForks: [string, number][] = [...owned]
    .sort((a, b) => b.forkCount - a.forkCount)
    .slice(0, 5)
    .map((r) => [r.name, r.forkCount]);

  // Persona signals. Hour-of-day comes from a sample of the top repo's
  // 2026 commit history (max 100 commits); everything else comes from
  // the contribution calendar, which has no clock times.
  const weekendContrib = sortedDays
    .filter((d) => {
      const dow = new Date(`${d.date}T12:00:00Z`).getUTCDay();
      return dow === 0 || dow === 6;
    })
    .reduce((s, d) => s + d.contributionCount, 0);
  const weekendShare = totalContrib > 0 ? weekendContrib / totalContrib : 0;

  const activeDays = sortedDays
    .filter((d) => d.contributionCount > 0)
    .map((d) => d.contributionCount)
    .sort((a, b) => a - b);
  const medianActive =
    activeDays.length > 0 ? activeDays[Math.floor(activeDays.length / 2)] : 0;
  const burstRatio = medianActive > 0 ? busiestDay.n / medianActive : busiestDay.n;

  let nightShare = 0;
  let weekdayDayShare = 0;
  if (topRepo) {
    try {
      const hist = await graphql<{
        repository: {
          defaultBranchRef: {
            target: { history: { nodes: { committedDate: string }[] } };
          } | null;
        } | null;
      }>(HISTORY_QUERY, { author: user.id, owner: byRepo[0].repository.owner.login, name: topRepo, from, to }, token);
      const dates = hist.repository?.defaultBranchRef?.target.history.nodes ?? [];
      if (dates.length > 0) {
        let night = 0;
        let day = 0;
        for (const { committedDate } of dates) {
          const dt = new Date(committedDate);
          const hour = dt.getUTCHours();
          const dow = dt.getUTCDay();
          if (hour >= 22 || hour < 5) night += 1;
          if (dow >= 1 && dow <= 5 && hour >= 9 && hour < 17) day += 1;
        }
        nightShare = night / dates.length;
        weekdayDayShare = day / dates.length;
      }
    } catch {
      // Hour sampling is best-effort; calendar-only signals still work.
    }
  }

  const activity = {
    nightShare,
    weekendShare,
    burstRatio,
    busiestDay: busiestDay.n,
    weekdayDayShare,
  };
  const persona = derivePersona(activity);

  const displayName = user.name?.trim() || handle;
  const busyDate = busiestDay.date
    ? `${MONTHS[Number(busiestDay.date.slice(5, 7)) - 1].slice(0, 3)} ${Number(busiestDay.date.slice(8, 10))}`
    : '';

  const base = {
    key: handle,
    developerId: user.id,
    topRepoId: byRepo[0]?.repository.id ?? '',
    activity,
    aiGenerated: false,
    name: displayName,
    handle,
    initials: initialsFor(displayName, handle),
    color: colorFor(handle),
    avatarUrl: user.avatarUrl,
    bio: user.bio ?? '',
    followers: user.followers.totalCount,
    following: user.following.totalCount,
    publicRepos: user.repositories.totalCount,
    commits,
    repos: user.repositories.totalCount,
    prs,
    totalContrib,
    topRepo,
    topRepoCommits,
    starredRepo,
    stars,
    busyMonth: MONTHS[busyMonthIdx],
    busyMonthN: monthTotals[busyMonthIdx],
    issuesClosed: issues,
    // GitHub GraphQL does not expose lines added/removed or follower
    // growth without paging every commit. Honest zeros; the frontend
    // treats 0 as "not available".
    linesAdded: 0,
    linesRemoved: 0,
    followersGained: 0,
    persona,
    busy: { date: busyDate, n: busiestDay.n, repo: topRepo },
    streak,
    drought,
    topLang,
    ghostLang,
    topRepos,
    topLangs,
    // Top contributions by repo: same source as topRepos (commits). The
    // frontend shows both lists; they match until PR/review attribution
    // is added.
    topContrib: topRepos,
    topForks,
  };

  const narration = staticNarration(base);
  return { ...base, personaLine: narration.personaLine, roasts: narration.roasts, quest: narration.quest };
}
