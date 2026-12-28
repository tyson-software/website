import { createHash } from 'node:crypto';
import { getCache, ipAddress, metric } from '@vercel/functions';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY_BYTES = 4096;
const ALLOWED_APPS = new Set(['sunday-voice', 'tyson-software']);

const DEFAULT_RATE_LIMIT_MAX = 5;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const MAX_LOCAL_RATE_LIMIT_KEYS = 2000;

const localRateLimitStore = new Map();
let runtimeCache = null;

function parsePositiveInt(raw, fallback, min, max) {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

function getRateLimitConfig() {
  return {
    maxRequests: parsePositiveInt(
      process.env.WAITLIST_RATE_LIMIT_MAX,
      DEFAULT_RATE_LIMIT_MAX,
      1,
      1000
    ),
    windowMs: parsePositiveInt(
      process.env.WAITLIST_RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      1000,
      24 * 60 * 60 * 1000
    ),
  };
}

function extractFirstIp(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return '';
  return (headerValue.split(',')[0]?.trim() || '').slice(0, 128);
}

function getClientIp(request) {
  // On Vercel, x-real-ip (via ipAddress) and x-vercel-forwarded-for are set by the edge
  const vercelIp = ipAddress(request)?.trim();
  if (vercelIp) return vercelIp.slice(0, 128);

  const vercelForwarded = extractFirstIp(request.headers?.get('x-vercel-forwarded-for'));
  if (vercelForwarded) return vercelForwarded;

  const forwarded = extractFirstIp(request.headers?.get('x-forwarded-for'));
  if (forwarded) return forwarded;

  return 'unknown';
}

function hashClientIp(ip) {
  return createHash('sha256').update(`waitlist-rl:${ip}`).digest('hex').slice(0, 32);
}

function getRuntimeCache() {
  if (!process.env.VERCEL) return null;
  if (!runtimeCache) {
    runtimeCache = getCache({ namespace: 'waitlist-rl' });
  }
  return runtimeCache;
}

function setLocalEntry(key, entry, now) {
  if (localRateLimitStore.size >= MAX_LOCAL_RATE_LIMIT_KEYS && !localRateLimitStore.has(key)) {
    for (const [existingKey, existingEntry] of localRateLimitStore.entries()) {
      if (existingEntry.resetAt <= now) {
        localRateLimitStore.delete(existingKey);
      }
    }
    if (localRateLimitStore.size >= MAX_LOCAL_RATE_LIMIT_KEYS) {
      const oldestKey = localRateLimitStore.keys().next().value;
      if (oldestKey !== undefined) {
        localRateLimitStore.delete(oldestKey);
      }
    }
  }
  localRateLimitStore.set(key, entry);
}

async function checkRateLimit(request, now = Date.now()) {
  const { maxRequests, windowMs } = getRateLimitConfig();
  const windowId = Math.floor(now / windowMs);
  const resetAt = (windowId + 1) * windowMs;
  const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
  const resetEpochSec = Math.ceil(resetAt / 1000);
  const ipKey = hashClientIp(getClientIp(request));
  const cacheKey = `v1:${ipKey}:${windowId}`;

  const localEntry = localRateLimitStore.get(ipKey);
  const localCount = localEntry && localEntry.windowId === windowId ? localEntry.count : 0;

  let remoteCount = 0;
  const cache = getRuntimeCache();
  if (cache && localCount < maxRequests) {
    try {
      const cached = await cache.get(cacheKey);
      if (cached && typeof cached.count === 'number' && Number.isFinite(cached.count)) {
        remoteCount = cached.count;
      }
    } catch {
      // Fall back cleanly to per-instance in-memory tracking
    }
  }

  const refreshedLocal = localRateLimitStore.get(ipKey);
  const latestLocalCount =
    refreshedLocal && refreshedLocal.windowId === windowId ? refreshedLocal.count : 0;
  const currentCount = Math.max(latestLocalCount, remoteCount);

  if (currentCount >= maxRequests) {
    setLocalEntry(ipKey, { windowId, count: currentCount, resetAt }, now);
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetEpochSec,
      retryAfterSec,
    };
  }

  const nextCount = currentCount + 1;
  setLocalEntry(ipKey, { windowId, count: nextCount, resetAt }, now);

  if (cache) {
    try {
      await cache.set(cacheKey, { count: nextCount }, { ttl: retryAfterSec + 5 });
    } catch {
      // Ignore transient cache write errors; local state already recorded the hit
    }
  }

  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - nextCount),
    resetEpochSec,
    retryAfterSec,
  };
}

function rateLimitHeaders(rateLimit) {
  const headers = {
    'X-RateLimit-Limit': String(rateLimit.limit),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
    'X-RateLimit-Reset': String(rateLimit.resetEpochSec),
  };
  if (!rateLimit.allowed) {
    headers['Retry-After'] = String(rateLimit.retryAfterSec);
  }
  return headers;
}

export function resetRateLimitStore() {
  localRateLimitStore.clear();
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function fetchWithTimeout(url, options, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function persistToResend({ email, app, timestamp }) {
  const apiKey = process.env.RESEND_API_KEY;
  const audienceId = process.env.RESEND_AUDIENCE_ID;
  const notifyTo = process.env.WAITLIST_NOTIFY_EMAIL || 'tyson@tyson.software';
  const fromAddress = process.env.RESEND_FROM_EMAIL || 'Tyson Software <onboarding@resend.dev>';

  if (audienceId) {
    const res = await fetchWithTimeout(
      `https://api.resend.com/audiences/${encodeURIComponent(audienceId)}/contacts`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, unsubscribed: false }),
      }
    );
    if (!res.ok) {
      throw new Error(`Resend audience request failed (${res.status})`);
    }
    return;
  }

  const res = await fetchWithTimeout('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [notifyTo],
      subject: `[Tyson Software] New ${app} early-access signup`,
      text: `New waitlist signup for ${app}\nEmail: ${email}\nTimestamp: ${timestamp}\nSource: tyson.software`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend email request failed (${res.status})`);
  }
}

async function persistToSupabase({ email, app, timestamp }) {
  const baseUrl = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const table = process.env.SUPABASE_WAITLIST_TABLE || 'waitlist_signups';

  const res = await fetchWithTimeout(`${baseUrl}/rest/v1/${encodeURIComponent(table)}`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      email,
      app,
      source: 'tyson.software',
      created_at: timestamp,
    }),
  });
  if (!res.ok) {
    throw new Error(`Supabase insert failed (${res.status})`);
  }
}

async function persistToWebhook({ email, app, timestamp }) {
  const webhookUrl = process.env.WAITLIST_WEBHOOK_URL;
  const res = await fetchWithTimeout(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event: 'waitlist.signup',
      app,
      email,
      source: 'tyson.software',
      timestamp,
    }),
  });
  if (!res.ok) {
    throw new Error(`Webhook request failed (${res.status})`);
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'POST, OPTIONS',
    },
  });
}

export async function POST(request) {
  const startedAt = performance.now();
  let outcome = 'error';
  let sink = 'none';
  let app = 'sunday-voice';
  let rlHeaders = {};

  try {
    const rateLimit = await checkRateLimit(request);
    rlHeaders = rateLimitHeaders(rateLimit);
    if (!rateLimit.allowed) {
      outcome = 'rate_limited';
      return jsonResponse(
        { ok: false, error: 'Too many requests. Please try again later.' },
        429,
        rlHeaders
      );
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      outcome = 'payload_too_large';
      return jsonResponse({ ok: false, error: 'Request payload is too large.' }, 413, rlHeaders);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      outcome = 'invalid_json';
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400, rlHeaders);
    }

    if (typeof payload.app === 'string' && ALLOWED_APPS.has(payload.app)) {
      app = payload.app;
    }

    // Silently accept bot submissions that fill the hidden honeypot field
    if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
      outcome = 'honeypot';
      return jsonResponse(
        {
          ok: true,
          message: "You're on the Sunday Voice updates list.",
        },
        200,
        rlHeaders
      );
    }

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      outcome = 'invalid_email';
      return jsonResponse({ ok: false, error: 'Please enter a valid email address.' }, 400, rlHeaders);
    }

    const record = {
      email,
      app,
      timestamp: new Date().toISOString(),
    };

    if (process.env.RESEND_API_KEY) {
      sink = 'resend';
      await persistToResend(record);
    } else if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      sink = 'supabase';
      await persistToSupabase(record);
    } else if (process.env.WAITLIST_WEBHOOK_URL) {
      sink = 'webhook';
      await persistToWebhook(record);
    } else {
      sink = 'log';
      console.info(
        JSON.stringify({
          event: 'waitlist.signup',
          app: record.app,
          source: 'tyson.software',
          storage: 'unconfigured',
          timestamp: record.timestamp,
        })
      );
    }

    outcome = 'success';
    return jsonResponse(
      {
        ok: true,
        message: "You're on the Sunday Voice updates list—we'll share notes as new songs and features ship.",
      },
      200,
      rlHeaders
    );
  } catch (err) {
    outcome = 'upstream_error';
    console.error('[waitlist] Failed to record signup:', err?.message || err);
    return jsonResponse(
      { ok: false, error: 'Could not save your signup right now. Please try again in a moment.' },
      502,
      rlHeaders
    );
  } finally {
    metric('waitlist.signup', 1, { outcome, app, sink });
    metric('waitlist.duration_ms', Math.round(performance.now() - startedAt), { outcome, sink });
  }
}
