// Narration through the Netlify AI Gateway.
//
// The official Anthropic SDK is used with NO key or base URL in code.
// Netlify AI Gateway injects ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL
// into the function environment, and the SDK reads both from env.
// (If the gateway ever stops injecting the base URL, the fix is env
// config on Netlify, never a hardcoded key in this repo.)
//
// On any failure — gateway error, bad JSON, failed validation — the
// caller gets deterministic static text built from the profile numbers.
import Anthropic from '@anthropic-ai/sdk';
import type { DevProfile, Narration, RoastIntensity } from './types.js';

// Confirm the exact model ID in the Netlify AI Gateway model list.
const MODEL = 'claude-sonnet-5-5';

const SYSTEM_PROMPT = `You write year-in-review narration for a developer's GitHub year.
Return JSON only, no markdown, no extra text, with exactly these keys:
{"personaLine": string, "roasts": {"gentle": string, "honest": string, "savage": string}, "quest": string}
Rules: gentle is kind and encouraging. Honest is dry and direct. Savage is sharp and funny but NEVER about identity, appearance, gender, race, nationality, disability, or any personal trait — only about the code and the work habits. Keep every string under 280 characters. Write in plain, direct sentences.`;

export function validateNarration(value: unknown): Narration | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const isText = (x: unknown): x is string =>
    typeof x === 'string' && x.trim().length > 0 && x.length <= 600;
  if (!isText(v.personaLine) || !isText(v.quest)) return null;
  const roasts = v.roasts as Record<string, unknown> | undefined;
  if (!roasts) return null;
  const intensities: RoastIntensity[] = ['gentle', 'honest', 'savage'];
  for (const k of intensities) {
    if (!isText(roasts[k])) return null;
  }
  return {
    personaLine: (v.personaLine as string).trim(),
    roasts: {
      gentle: (roasts.gentle as string).trim(),
      honest: (roasts.honest as string).trim(),
      savage: (roasts.savage as string).trim(),
    },
    quest: (v.quest as string).trim(),
  };
}

export interface NarrationInput {
  name: string;
  commits: number;
  repos: number;
  prs: number;
  totalContrib: number;
  topRepo: string;
  topRepoCommits: number;
  stars: number;
  busyMonth: string;
  busyMonthN: number;
  streak: number;
  drought: number;
  topLang: string;
  ghostLang: string;
  persona: string;
}

/** Deterministic fallback narration, built from the profile numbers only. */
export function staticNarration(p: NarrationInput): Narration {
  const personaLines: Record<string, string> = {
    'Night Owl': `Most of the ${p.commits} commits landed after 10pm. The day job ends, and the real coding begins.`,
    'Weekend Warrior': `The best work landed on weekends. The week is for meetings. The weekend is for shipping.`,
    'Burst Coder': `Quiet for weeks, then a flood of commits. ${p.name} does not code. ${p.name} erupts.`,
    '9-to-5er': `Commits landed in work hours, almost never at 3am. Suspiciously healthy, for a developer.`,
    'Steady Machine': `Commits landed almost every day, weekdays and weekends. The code never sleeps, and neither does ${p.name}.`,
  };
  const quests: Record<string, string> = {
    'Night Owl': 'Ship one thing before midnight for a change.',
    'Weekend Warrior': 'Take one weekend off. The repos will survive.',
    'Burst Coder': 'Write one test before the next big release.',
    '9-to-5er': 'Ship one thing that is purely for fun.',
    'Steady Machine': 'Take one day off. The streak will survive.',
  };
  return {
    personaLine: personaLines[p.persona] ?? `${p.commits} commits across ${p.repos} repos in ${p.topLang}.`,
    roasts: {
      gentle: `${p.commits.toLocaleString('en-US')} commits this year across ${p.repos} repos. Slow and steady still ships.`,
      honest: `${p.topRepo} got ${p.topRepoCommits.toLocaleString('en-US')} of the commits. The other ${p.repos - 1} repos are still waiting.`,
      savage: `${p.streak} days straight at best, then a ${p.drought}-day drought. Even the ${p.topLang} could not save that stretch.`,
    },
    quest: quests[p.persona] ?? 'Write one test. Just one.',
  };
}

/** Generate all three roast intensities plus persona line and quest in one call. */
export async function generateNarration(profile: DevProfile): Promise<Narration> {
  const fallback = staticNarration(profile);
  try {
    const client = new Anthropic();
    const prompt = [
      `Developer: ${profile.name} (@${profile.handle})`,
      `Persona: ${profile.persona}`,
      `Commits in 2026: ${profile.commits}`,
      `Total contributions: ${profile.totalContrib}`,
      `Repos touched: ${profile.repos}`,
      `Pull requests: ${profile.prs}`,
      `Top repo: ${profile.topRepo} (${profile.topRepoCommits} commits)`,
      `Most starred repo: ${profile.starredRepo} (${profile.stars} stars)`,
      `Top language: ${profile.topLang}`,
      `Ghost language (barely touched): ${profile.ghostLang || 'none'}`,
      `Busiest month: ${profile.busyMonth} (${profile.busyMonthN} contributions)`,
      `Busiest day: ${profile.busy.date} (${profile.busy.n} commits in ${profile.busy.repo})`,
      `Longest streak: ${profile.streak} days. Longest drought: ${profile.drought} days.`,
      `Write the narration for this developer.`,
    ].join('\n');
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    });
    const textBlock = message.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') return fallback;
    let parsed: unknown;
    try {
      parsed = JSON.parse(textBlock.text);
    } catch {
      return fallback;
    }
    return validateNarration(parsed) ?? fallback;
  } catch {
    return fallback;
  }
}
