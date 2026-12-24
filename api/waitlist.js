import { metric } from '@vercel/functions';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_BODY_BYTES = 4096;
const ALLOWED_APPS = new Set(['sunday-voice', 'tyson-software']);

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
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

  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      outcome = 'payload_too_large';
      return jsonResponse({ ok: false, error: 'Request payload is too large.' }, 413);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      outcome = 'invalid_json';
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
    }

    if (typeof payload.app === 'string' && ALLOWED_APPS.has(payload.app)) {
      app = payload.app;
    }

    // Silently accept bot submissions that fill the hidden honeypot field
    if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
      outcome = 'honeypot';
      return jsonResponse({
        ok: true,
        message: "You're on the Sunday Voice updates list.",
      });
    }

    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      outcome = 'invalid_email';
      return jsonResponse({ ok: false, error: 'Please enter a valid email address.' }, 400);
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
          email: record.email,
          source: 'tyson.software',
          timestamp: record.timestamp,
        })
      );
    }

    outcome = 'success';
    return jsonResponse({
      ok: true,
      message: "You're on the Sunday Voice updates list—we'll share notes as new songs and features ship.",
    });
  } catch (err) {
    outcome = 'upstream_error';
    console.error('[waitlist] Failed to record signup:', err?.message || err);
    return jsonResponse(
      { ok: false, error: 'Could not save your signup right now. Please try again in a moment.' },
      502
    );
  } finally {
    metric('waitlist.signup', 1, { outcome, app, sink });
    metric('waitlist.duration_ms', Math.round(performance.now() - startedAt), { outcome, sink });
  }
}
