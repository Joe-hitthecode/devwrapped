// Shared response shapes. DevProfile matches the frontend contract in
// ~/workspace/dev-wrapped/lib/sample-data.ts, extended with the public
// GitHub profile fields (avatarUrl, bio, followers, following, publicRepos).

export type RoastIntensity = 'gentle' | 'honest' | 'savage';

export interface Narration {
  personaLine: string;
  roasts: Record<RoastIntensity, string>;
  quest: string;
}

export interface DevProfile {
  developerId?: string;
  topRepoId?: string;
  activity?: import('./github.js').PersonaSignals;
  aiGenerated?: boolean;
  key: string;
  name: string;
  handle: string;
  initials: string;
  color: string;
  // Public GitHub profile fields.
  avatarUrl: string;
  bio: string;
  followers: number;
  following: number;
  publicRepos: number;
  commits: number;
  repos: number;
  prs: number;
  totalContrib: number;
  topRepo: string;
  topRepoCommits: number;
  starredRepo: string;
  stars: number;
  busyMonth: string;
  busyMonthN: number;
  issuesClosed: number;
  linesAdded: number;
  linesRemoved: number;
  followersGained: number;
  persona: string;
  personaLine: string;
  busy: { date: string; n: number; repo: string };
  streak: number;
  drought: number;
  topLang: string;
  ghostLang: string;
  roasts: Record<RoastIntensity, string>;
  quest: string;
  topRepos: [string, number][];
  topLangs: [string, number][];
  topContrib: [string, number][];
  topForks: [string, number][];
}

export interface FeedPerson {
  name: string;
  initials: string;
  color: string;
  commits: number;
  persona: string;
  topRepo: string;
  topLang: string;
  line: string;
}

export interface GlobeDev {
  handle: string;
  name: string;
  initials: string;
  color: string;
  country: string;
  commits: number;
  repos: number;
}

export interface GlobeResponse {
  stats: {
    developers: number;
    commits: number;
    projects: number;
    topCountry: string | null;
  };
  countries: { country: string; commits: number; developers: number }[];
  devs: GlobeDev[];
  leaderboard: { rank: number; handle: string; name: string; country: string; commits: number }[];
}
