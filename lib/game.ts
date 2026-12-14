// GitRoulette: profile fetch, caching, and the random draw.
import { getSql } from './db.js';
import {
  graphql,
  GitHubNotFoundError,
  GitHubUpstreamError,
} from './github.js';
import {
  generateName,
  loadMissRate,
  loadPool,
  pickFromPool,
  type Rng,
} from './game-names.js';
import { randomInt } from 'node:crypto';

export interface StatsPeriod {
  from: string;
  to: string;
}

export interface GameProfile {
  username: string;
  name: string;
  bio: string;
  avatarUrl: string;
  createdAt: string;
  followers: number;
  following: number;
  publicRepos: number;
  commits: number;
  starredRepos: number;
  contributions: number;
}

export interface ValidDraw {
  valid: true;
  profile: GameProfile;
  statsPeriod: StatsPeriod;
}

export type DrawResult = ValidDraw | { valid: false; username?: string };

const CACHE_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPO_PAGES = 50; // 5,000 public repos; beyond that we refuse rather than guess.

/** Last 365 days ending at the most recent UTC midnight. */
export function statsPeriod(now = new Date()): StatsPeriod {
  const to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { from: new Date(to - 365 * DAY_MS).toISOString(), to: new Date(to).toISOString() };
}

// ---------------------------------------------------------------------------
// GitHub fetch
// ---------------------------------------------------------------------------

interface GameUserData {
  user: {
    login: string;
    name: string | null;
    bio: string | null;
    avatarUrl: string;
    createdAt: string;
    followers: { totalCount: number };
    following: { totalCount: number };
    publicRepos: { totalCount: number };
    starred: RepoPage;
    contributionsCollection: {
      totalCommitContributions: number;
      restrictedContributionsCount: number;
      contributionCalendar: { totalContributions: number };
    };
  } | null;
}

interface RepoPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: ({ stargazerCount: number } | null)[];
}

const GAME_QUERY = `
  query GameProfile($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      login name bio avatarUrl createdAt
      followers { totalCount }
      following { totalCount }
      publicRepos: repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
      starred: repositories(privacy: PUBLIC, ownerAffiliations: OWNER, first: 100,
          orderBy: { field: STARGAZERS, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes { stargazerCount }
      }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        restrictedContributionsCount
        contributionCalendar { totalContributions }
      }
    }
  }`;

const MORE_REPOS_QUERY = `
  query MoreRepos($login: String!, $after: String!) {
    user(login: $login) {
      starred: repositories(privacy: PUBLIC, ownerAffiliations: OWNER, first: 100, after: $after,
          orderBy: { field: STARGAZERS, direction: DESC }) {
        pageInfo { hasNextPage endCursor }
        nodes { stargazerCount }
      }
    }
  }`;

const EXISTS_QUERY = `query Exists($login: String!) { user(login: $login) { login } }`;

function requireCount(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new GitHubUpstreamError(`GitHub did not return a usable ${label}.`, 502);
  }
  return value;
}

function requireToken(): string {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new GameConfigError('GitHub is not configured on this backend (GITHUB_TOKEN is missing).');
  return token;
}

export class GameConfigError extends Error {}

/** Counts public repos with at least one star. Repos come back sorted by stars, so stop at the first zero. */
async function countStarredRepos(first: RepoPage, login: string, token: string): Promise<number> {
  let page = first;
  let count = 0;
  for (let i = 0; i < MAX_REPO_PAGES; i++) {
    for (const node of page.nodes) {
      if (!node) continue;
      if (node.stargazerCount < 1) return count;
      count += 1;
    }
    if (!page.pageInfo.hasNextPage || !page.pageInfo.endCursor) return count;
    const next = await graphql<{ user: { starred: RepoPage } | null }>(
      MORE_REPOS_QUERY,
      { login, after: page.pageInfo.endCursor },
      token,
    );
    if (!next.user) throw new GitHubUpstreamError('GitHub user vanished mid-request.', 502);
    page = next.user.starred;
  }
  throw new GitHubUpstreamError('Too many repositories to count starred repos reliably.', 502);
}

/** Fetches a fresh profile from GitHub. Throws GitHubNotFoundError for a missing user. */
export async function fetchGameProfile(
  username: string,
  period: StatsPeriod,
): Promise<GameProfile> {
  const token = requireToken();
  const data = await graphql<GameUserData>(
    GAME_QUERY,
    { login: username, from: period.from, to: period.to },
    token,
  );
  const u = data.user;
  if (!u) throw new GitHubNotFoundError('GitHub user not found.');

  const cc = u.contributionsCollection;
  const restricted = requireCount(cc?.restrictedContributionsCount, 'private contribution count');
  const calendarTotal = requireCount(cc?.contributionCalendar?.totalContributions, 'contribution total');
  const starredRepos = await countStarredRepos(u.starred, u.login, token);
  if (typeof u.login !== 'string' || !u.login || typeof u.createdAt !== 'string' || !u.createdAt) {
    throw new GitHubUpstreamError('GitHub returned an incomplete profile.', 502);
  }

  return {
    username: u.login,
    name: u.name?.trim() || u.login,
    bio: u.bio ?? '',
    avatarUrl: u.avatarUrl ?? '',
    createdAt: new Date(u.createdAt).toISOString(),
    followers: requireCount(u.followers?.totalCount, 'follower count'),
    following: requireCount(u.following?.totalCount, 'following count'),
    publicRepos: requireCount(u.publicRepos?.totalCount, 'public repo count'),
    commits: requireCount(cc?.totalCommitContributions, 'commit count'),
    starredRepos,
    // The calendar total includes private contributions only when the user
    // opted in; restrictedContributionsCount is that same private share.
    contributions: Math.max(0, calendarTotal - restricted),
  };
}

/** True if a GitHub login exists. Throws on any GitHub failure. */
export async function githubUserExists(login: string): Promise<boolean> {
  const data = await graphql<{ user: { login: string } | null }>(
    EXISTS_QUERY,
    { login },
    requireToken(),
  );
  return data.user !== null;
}

// ---------------------------------------------------------------------------
// Cached lookup
// ---------------------------------------------------------------------------

/** Profile for a login, from cache when fresh for the current stats period. */
export async function getGameProfile(username: string, now = new Date()): Promise<ValidDraw> {
  const period = statsPeriod(now);
  const key = username.toLowerCase();

  try {
    const rows = (await getSql()`
      SELECT profile, stats_to, updated_at FROM game_profiles WHERE username_lower = ${key}
    `) as { profile: GameProfile; stats_to: string; updated_at: string }[];
    const row = rows[0];
    if (
      row &&
      new Date(row.stats_to).getTime() === new Date(period.to).getTime() &&
      now.getTime() - new Date(row.updated_at).getTime() < CACHE_MS
    ) {
      return { valid: true, profile: row.profile, statsPeriod: period };
    }
  } catch {
    // Cache is an optimisation; fall through to GitHub.
  }

  const profile = await fetchGameProfile(username, period);
  try {
    await getSql()`
      INSERT INTO game_profiles (username_lower, profile, stats_to, updated_at)
      VALUES (${profile.username.toLowerCase()}, ${JSON.stringify(profile)}::jsonb, ${period.to}, now())
      ON CONFLICT (username_lower) DO UPDATE SET
        profile = EXCLUDED.profile, stats_to = EXCLUDED.stats_to, updated_at = now()`;
  } catch {
    // Ignore cache write failures.
  }
  return { valid: true, profile, statsPeriod: period };
}

// ---------------------------------------------------------------------------
// Random draw
// ---------------------------------------------------------------------------

export interface DrawDeps {
  rng?: Rng;
  pool?: readonly string[];
  missRate?: number;
  getProfile?: (username: string) => Promise<ValidDraw>;
  exists?: (username: string) => Promise<boolean>;
}

const MISS_ATTEMPTS = 6;
const POOL_ATTEMPTS = 3;

/** One draw. Never caches. GitHub failures propagate so the player keeps their chance. */
export async function drawRandomUser(deps: DrawDeps = {}): Promise<DrawResult> {
  const rng = deps.rng ?? ((n) => randomInt(n));
  const pool = deps.pool ?? loadPool();
  const missRate = deps.missRate ?? loadMissRate();
  const getProfile = deps.getProfile ?? ((u) => getGameProfile(u));
  const exists = deps.exists ?? githubUserExists;

  // rng(1_000_000) / 1_000_000 is uniform in [0, 1).
  if (rng(1_000_000) / 1_000_000 < missRate) {
    // The generated name must really be unclaimed, or the "miss" would be a lie.
    for (let i = 0; i < MISS_ATTEMPTS; i++) {
      const candidate = generateName(rng);
      if (!(await exists(candidate))) return { valid: false, username: candidate };
    }
    throw new GitHubUpstreamError('Could not find an unclaimed username to draw.', 502);
  }

  const tried = new Set<string>();
  for (let i = 0; i < POOL_ATTEMPTS; i++) {
    const username = pickFromPool(pool, rng);
    if (tried.has(username.toLowerCase())) continue;
    tried.add(username.toLowerCase());
    try {
      return await getProfile(username);
    } catch (e) {
      if (e instanceof GitHubNotFoundError) continue; // stale pool entry: redraw
      throw e;
    }
  }
  throw new GitHubUpstreamError('Could not load a user from the pool.', 502);
}
