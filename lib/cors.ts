// CORS for the separate frontend project.
//
// Allowed origins come from FRONTEND_ORIGIN (comma-separated). When it is
// unset, the prototype falls back to `*` — set FRONTEND_ORIGIN to the real
// frontend origin before going public.

function allowedOrigins(): string[] {
  return (process.env.FRONTEND_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  const allowed = allowedOrigins();
  // No list configured: open prototype mode.
  // List configured: echo the origin only when it is listed; otherwise
  // answer with the first listed origin, which the browser then rejects
  // for any other origin.
  const allowOrigin =
    allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, X-Owner-Token, X-GitHub-Token, X-Game-Player',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    Vary: 'Origin',
  };
}

/** Returns a 204 preflight response for OPTIONS, or null for other methods. */
export function preflight(request: Request): Response | null {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  return null;
}
