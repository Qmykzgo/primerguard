/**
 * Vercel Serverless Function Proxy for PrimerGuard Live Multi-Agent Optimizer.
 * Uses process.env.GEMINI_API_KEY server-side so judges can run live Gemini
 * optimization without supplying their own API key.
 */

declare const process: {
  env: Record<string, string | undefined>;
};

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite'] as const);
type AllowedModel = 'gemini-helium' | 'gemini-3.5-flash-lite';

const MAX_PROMPT_LENGTH = 8000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const UPSTREAM_TIMEOUT_MS = 18000;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const ipRateLimits = new Map<string, RateLimitEntry>();

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function checkRateLimit(ip: string): {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
  const now = Date.now();

  // Opportunistic cleanup so warm serverless instances stay bounded
  if (ipRateLimits.size > 500) {
    for (const [key, entry] of ipRateLimits.entries()) {
      if (now >= entry.resetAt) {
        ipRateLimits.delete(key);
      }
    }
  }

  const existing = ipRateLimits.get(ip);
  if (!existing || now >= existing.resetAt) {
    ipRateLimits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return {
      allowed: true,
      remaining: RATE_LIMIT_MAX_REQUESTS - 1,
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - existing.count),
    retryAfterSeconds: 0,
  };
}

function isAllowedModel(value: unknown): value is AllowedModel {
  return typeof value === 'string' && ALLOWED_MODELS.has(value as AllowedModel);
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return jsonResponse({ error: 'Request body must be a JSON object.' }, 400);
  }

  const { prompt, model } = payload as { prompt?: unknown; model?: unknown };

  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    return jsonResponse({ error: 'Prompt must be a non-empty string.' }, 400);
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return jsonResponse(
      { error: `Prompt exceeds maximum allowed length of ${MAX_PROMPT_LENGTH} characters.` },
      400
    );
  }

  let selectedModel: AllowedModel = 'gemini-3.5-flash-lite';
  if (model !== undefined) {
    if (!isAllowedModel(model)) {
      return jsonResponse(
        { error: 'Unsupported model. Allowed values: gemini-helium, gemini-3.5-flash-lite.' },
        400
      );
    }
    selectedModel = model;
  }

  const apiKey =
    typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY?.trim() : undefined;

  if (!apiKey) {
    return jsonResponse({ fallback: true }, 503);
  }

  const clientIp = getClientIp(request);
  const rate = checkRateLimit(clientIp);
  if (!rate.allowed) {
    return jsonResponse(
      {
        error: 'Demo rate limit exceeded (max 20 requests/hour per IP).',
        fallback: true,
      },
      429,
      {
        'Retry-After': String(rate.retryAfterSeconds),
        'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
        'X-RateLimit-Remaining': '0',
      }
    );
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  const generationConfig: Record<string, unknown> = {
    temperature: 0.2,
    maxOutputTokens: 1024,
    responseMimeType: 'application/json',
  };
  if (selectedModel === 'gemini-helium') {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  try {
    const upstreamRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: controller.signal,
    });

    if (!upstreamRes.ok) {
      const status = upstreamRes.status === 429 ? 429 : 502;
      return jsonResponse(
        {
          error: `Upstream Gemini API error (HTTP ${upstreamRes.status}).`,
          fallback: true,
        },
        status,
        {
          'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
          'X-RateLimit-Remaining': String(rate.remaining),
        }
      );
    }

    const data = (await upstreamRes.json()) as Record<string, unknown>;
    return jsonResponse(data, 200, {
      'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
      'X-RateLimit-Remaining': String(rate.remaining),
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return jsonResponse(
      {
        error: isAbort ? 'Upstream Gemini request timed out.' : 'Upstream Gemini request failed.',
        fallback: true,
      },
      isAbort ? 504 : 502,
      {
        'X-RateLimit-Limit': String(RATE_LIMIT_MAX_REQUESTS),
        'X-RateLimit-Remaining': String(rate.remaining),
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
