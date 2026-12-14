// Maps GitRoulette failures to JSON error responses.
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubTimeoutError,
  GitHubUpstreamError,
} from './github.js';
import { GameConfigError } from './game.js';
import { json } from './http.js';

export function gameErrorResponse(
  request: Request,
  e: unknown,
  headers: Record<string, string> = {},
): Response {
  const fail = (status: number, message: string) => json(request, { error: message }, status, headers);
  if (e instanceof GitHubNotFoundError) return fail(404, 'GitHub user not found.');
  if (e instanceof GitHubRateLimitError) return fail(429, 'GitHub rate limit reached. Try again in a few minutes.');
  if (e instanceof GitHubTimeoutError) return fail(504, 'GitHub took too long to respond.');
  if (e instanceof GitHubUpstreamError) return fail(e.status === 504 ? 504 : 502, 'GitHub is unavailable right now.');
  if (e instanceof GameConfigError) return fail(500, e.message);
  return fail(500, 'Something went wrong loading this player.');
}
