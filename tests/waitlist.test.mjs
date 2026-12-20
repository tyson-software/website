import test from 'node:test';
import assert from 'node:assert/strict';
import { POST, OPTIONS } from '../api/waitlist.js';
import { createDevServer } from '../dev-server.mjs';

function makePostRequest(body) {
  return new Request('https://tyson.software/api/waitlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('OPTIONS returns 204 with Allow header', async () => {
  const res = await OPTIONS();
  assert.equal(res.status, 204);
  assert.match(res.headers.get('allow') || '', /POST/);
});

test('POST accepts valid email and records to log fallback', async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.WAITLIST_WEBHOOK_URL;

  const res = await POST(makePostRequest({ email: 'Friend@Example.com', app: 'sunday-voice' }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.message, /Sunday Voice/i);
});

test('POST rejects invalid or missing email with 400', async () => {
  const res1 = await POST(makePostRequest({ email: 'not-an-email' }));
  assert.equal(res1.status, 400);
  const data1 = await res1.json();
  assert.equal(data1.ok, false);

  const res2 = await POST(makePostRequest({}));
  assert.equal(res2.status, 400);
});

test('POST rejects malformed JSON with 400 and oversized body with 413', async () => {
  const badJson = await POST(makePostRequest('{broken'));
  assert.equal(badJson.status, 400);

  const huge = await POST(makePostRequest('a'.repeat(5000)));
  assert.equal(huge.status, 413);
});

test('POST silently ignores honeypot submissions without calling external webhook', async () => {
  let called = false;
  const origFetch = globalThis.fetch;
  process.env.WAITLIST_WEBHOOK_URL = 'https://hooks.example.test/waitlist';
  globalThis.fetch = async () => {
    called = true;
    return new Response('ok', { status: 200 });
  };

  try {
    const res = await POST(
      makePostRequest({ email: 'bot@spam.example', website: 'https://spam.example' })
    );
    assert.equal(res.status, 200);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.WAITLIST_WEBHOOK_URL;
  }
});

test('POST forwards valid signup to WAITLIST_WEBHOOK_URL when configured', async () => {
  let captured = null;
  const origFetch = globalThis.fetch;
  process.env.WAITLIST_WEBHOOK_URL = 'https://hooks.example.test/waitlist';
  globalThis.fetch = async (url, opts) => {
    captured = { url, body: JSON.parse(opts.body) };
    return new Response('ok', { status: 200 });
  };

  try {
    const res = await POST(makePostRequest({ email: 'Singer@Church.org', app: 'sunday-voice' }));
    assert.equal(res.status, 200);
    assert.equal(captured.url, 'https://hooks.example.test/waitlist');
    assert.equal(captured.body.email, 'singer@church.org');
    assert.equal(captured.body.app, 'sunday-voice');
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.WAITLIST_WEBHOOK_URL;
  }
});

test('dev-server serves index.html, favicon.svg, and POST /api/waitlist with 200', async () => {
  const server = createDevServer({ quiet: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type') || '', /text\/html/);

    const favicon = await fetch(`${base}/assets/favicon.svg`);
    assert.equal(favicon.status, 200);
    assert.match(favicon.headers.get('content-type') || '', /image\/svg\+xml/);

    const signup = await fetch(`${base}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'integration@example.com', app: 'sunday-voice' }),
    });
    assert.equal(signup.status, 200);
    const json = await signup.json();
    assert.equal(json.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
