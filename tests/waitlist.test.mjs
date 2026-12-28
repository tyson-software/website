import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { POST, OPTIONS, resetRateLimitStore } from '../api/waitlist.js';
import { createDevServer } from '../dev-server.mjs';

beforeEach(() => {
  resetRateLimitStore();
});

function makePostRequest(body, extraHeaders = {}) {
  return new Request('https://tyson.software/api/waitlist', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-real-ip': '203.0.113.1',
      ...extraHeaders,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('OPTIONS returns 204 with Allow header', async () => {
  const res = await OPTIONS();
  assert.equal(res.status, 204);
  assert.match(res.headers.get('allow') || '', /POST/);
});

test('POST accepts valid email without logging subscriber email when storage is unconfigured', async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.WAITLIST_WEBHOOK_URL;

  const logs = [];
  const origInfo = console.info;
  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  const capture = (...args) => logs.push(args.map(String).join(' '));
  console.info = capture;
  console.log = capture;
  console.warn = capture;
  console.error = capture;

  try {
    const res = await POST(makePostRequest({ email: 'PrivateUser@Example.com', app: 'sunday-voice' }));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-ratelimit-limit'), '5');
    assert.equal(res.headers.get('x-ratelimit-remaining'), '4');
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.match(data.message, /Sunday Voice/i);

    assert.equal(logs.length, 1);
    const parsed = JSON.parse(logs[0]);
    assert.equal(parsed.event, 'waitlist.signup');
    assert.equal(parsed.app, 'sunday-voice');
    assert.equal(parsed.storage, 'unconfigured');
    assert.equal('email' in parsed, false);
    assert.doesNotMatch(logs.join('\n'), /privateuser|example\.com|@/i);
  } finally {
    console.info = origInfo;
    console.log = origLog;
    console.warn = origWarn;
    console.error = origError;
  }
});

test('POST enforces per-IP rate limiting (429) and protects Resend quota', async () => {
  let resendCalls = 0;
  const origFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = 're_test_dummy_key';
  delete process.env.RESEND_AUDIENCE_ID;
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://api.resend.com/')) {
      resendCalls += 1;
    }
    return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
  };

  try {
    for (let i = 0; i < 5; i += 1) {
      const res = await POST(
        makePostRequest(
          { email: `user${i}@example.com`, app: 'sunday-voice' },
          { 'x-real-ip': '203.0.113.10' }
        )
      );
      assert.equal(res.status, 200, `Request ${i + 1} should succeed`);
      assert.equal(res.headers.get('x-ratelimit-limit'), '5');
      assert.equal(res.headers.get('x-ratelimit-remaining'), String(4 - i));
    }
    assert.equal(resendCalls, 5);

    // 6th request from same IP must be rejected with 429 without calling Resend
    const blocked = await POST(
      makePostRequest(
        { email: 'spammer@example.com', app: 'sunday-voice' },
        { 'x-real-ip': '203.0.113.10' }
      )
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('x-ratelimit-remaining'), '0');
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
    const blockedData = await blocked.json();
    assert.equal(blockedData.ok, false);
    assert.equal(resendCalls, 5);

    // Spoofing x-forwarded-for cannot bypass x-real-ip rate limit on Vercel
    const spoofed = await POST(
      makePostRequest(
        { email: 'spoof@example.com', app: 'sunday-voice' },
        { 'x-real-ip': '203.0.113.10', 'x-forwarded-for': '192.0.2.99' }
      )
    );
    assert.equal(spoofed.status, 429);
    assert.equal(resendCalls, 5);

    // Distinct IP gets its own independent bucket
    const otherIp = await POST(
      makePostRequest(
        { email: 'other@example.com', app: 'sunday-voice' },
        { 'x-real-ip': '198.51.100.22' }
      )
    );
    assert.equal(otherIp.status, 200);
    assert.equal(otherIp.headers.get('x-ratelimit-remaining'), '4');
    assert.equal(resendCalls, 6);
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.RESEND_API_KEY;
  }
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

test('vercel.json configures a strict Content-Security-Policy alongside security headers', async () => {
  const raw = await fs.readFile(new URL('../vercel.json', import.meta.url), 'utf8');
  const config = JSON.parse(raw);
  const globalRule = config.headers?.find((entry) => entry.source === '/(.*)');
  assert.ok(globalRule, 'Global /(.*) header rule should exist');

  const headerMap = new Map(globalRule.headers.map((h) => [h.key, h.value]));
  assert.equal(headerMap.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headerMap.get('X-Frame-Options'), 'DENY');
  assert.equal(headerMap.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(headerMap.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');

  const csp = headerMap.get('Content-Security-Policy') || '';
  assert.match(csp, /\bdefault-src 'self'/);
  assert.match(csp, /\bscript-src 'self'/);
  assert.match(csp, /\bstyle-src 'self' https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /\bfont-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /\bimg-src 'self' data:/);
  assert.match(csp, /\bconnect-src 'self'/);
  assert.match(csp, /\bframe-ancestors 'none'/);
  assert.match(csp, /\bobject-src 'none'/);
  assert.match(csp, /\bbase-uri 'self'/);
  assert.match(csp, /\bform-action 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test('dev-server serves index.html, brand assets, and POST /api/waitlist with 200', async () => {
  const server = createDevServer({ quiet: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type') || '', /text\/html/);
    const html = await home.text();
    assert.match(
      html,
      /<nav class="site-nav"[^>]*>\s*<a href="#lyria-journal" class="nav-link" data-nav-target="lyria-journal">Lyria<\/a>\s*<a href="#sunday-voice" class="nav-link" data-nav-target="sunday-voice">Sunday Voice<\/a>\s*<a href="#just-dont-blunder" class="nav-link" data-nav-target="just-dont-blunder">Just Don't Blunder<\/a>\s*<a href="#contact" class="nav-link" data-nav-target="contact">Contact<\/a>\s*<\/nav>/
    );
    assert.match(
      html,
      /id="work"[\s\S]*id="lyria-journal"[\s\S]*01 \/ Musical Journal[\s\S]*id="lyria-stage"[\s\S]*id="sunday-voice"[\s\S]*02 \/ Vocal Training[\s\S]*chapter-status--sunday">Live<\/span>[\s\S]*href="https:\/\/sundayvoice\.app"[\s\S]*id="sunday-stage"[\s\S]*id="just-dont-blunder"[\s\S]*03 \/ Chess Trainer[\s\S]*id="jdb-stage"/
    );
    assert.match(
      html,
      /id="grok-bot"[\s\S]*05 \/ Studio Operations[\s\S]*Grok Bot[\s\S]*Business &amp; Billing Infrastructure[\s\S]*Launch &amp; Release Ops[\s\S]*Strategy &amp; Growth/
    );
    assert.doesNotMatch(html, /\balpha\b/i);
    assert.doesNotMatch(html, /coming soon/i);
    assert.doesNotMatch(html, /get updates/i);
    assert.doesNotMatch(html, /waitlist/i);
    assert.doesNotMatch(html, /<form\b/i);
    assert.match(html, /Exceptional care\./);
    assert.doesNotMatch(html, /Unreasonable care\./);

    assert.match(html, /property="og:image" content="https:\/\/tyson\.software\/assets\/og-1200x630\.png"/);
    assert.match(html, /name="twitter:site" content="@TysonSoftware"/);
    assert.match(html, /name="twitter:image" content="https:\/\/tyson\.software\/assets\/og-1200x630\.png"/);

    // Parse and verify Organization JSON-LD sameAs and support ContactPoint
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, 'Organization JSON-LD should be present');
    const orgJson = JSON.parse(ldMatch[1]);
    assert.deepEqual(orgJson.sameAs, [
      'https://x.com/TysonSoftware',
      'https://www.youtube.com/@tysonsoftware',
      'https://www.instagram.com/tysonsoftware/',
      'https://www.threads.net/@tysonsoftware',
      'https://www.facebook.com/tysonsoftware',
      'https://www.linkedin.com/company/tyson-software',
      'https://github.com/tyson-software',
    ]);
    assert.equal(orgJson.contactPoint?.[0]?.email, 'support@tyson.software');

    // Verify footer Contact & Support, Legal, and curated 5 visible social links
    assert.doesNotMatch(html, /id="footer-email-link"/);
    assert.doesNotMatch(html, /mailto:tyson@tyson\.software/);
    assert.match(html, /id="footer-support-link" href="mailto:support@tyson\.software"/);
    assert.match(html, /id="footer-privacy-link" href="\/privacy"/);
    assert.match(html, /id="footer-terms-link" href="\/terms"/);
    assert.match(html, /id="footer-x-link" href="https:\/\/x\.com\/TysonSoftware"/);
    assert.match(html, /id="footer-youtube-link" href="https:\/\/www\.youtube\.com\/@tysonsoftware"/);
    assert.match(html, /id="footer-instagram-link" href="https:\/\/www\.instagram\.com\/tysonsoftware\/"/);
    assert.match(html, /id="footer-linkedin-link" href="https:\/\/www\.linkedin\.com\/company\/tyson-software"/);
    assert.match(html, /id="footer-github-link" href="https:\/\/github\.com\/tyson-software"/);
    assert.doesNotMatch(html, /id="footer-threads-link"|id="footer-facebook-link"/);

    assert.match(html, /\/assets\/mark-transparent\.svg/);
    assert.match(html, /\/assets\/apps\/lyria-journal\/icon\.svg/);
    assert.match(html, /\/assets\/apps\/sunday-voice\/icon\.svg/);
    assert.match(html, /\/assets\/apps\/just-dont-blunder\/icon-512\.png/);
    assert.doesNotMatch(html, /og-image\.png|favicon\.svg|favicon-32x32\.png|tyson-software-(bolt|logo)/);

    const expectedAssets = [
      ['/favicon.ico', /image\/x-icon/],
      ['/assets/favicon.ico', /image\/x-icon/],
      ['/assets/favicon-32.png', /image\/png/],
      ['/assets/icon.svg', /image\/svg\+xml/],
      ['/assets/apple-touch-icon.png', /image\/png/],
      ['/assets/icon-192.png', /image\/png/],
      ['/assets/icon-512.png', /image\/png/],
      ['/assets/mark-transparent.svg', /image\/svg\+xml/],
      ['/assets/og-1200x630.png', /image\/png/],
      ['/assets/site.webmanifest', /application\/manifest\+json/],
      ['/assets/apps/lyria-journal/icon.svg', /image\/svg\+xml/],
      ['/assets/apps/sunday-voice/icon.svg', /image\/svg\+xml/],
      ['/assets/apps/just-dont-blunder/icon-512.png', /image\/png/],
    ];

    for (const [assetPath, mimeRegex] of expectedAssets) {
      const res = await fetch(`${base}${assetPath}`);
      assert.equal(res.status, 200, `${assetPath} should return 200`);
      assert.match(res.headers.get('content-type') || '', mimeRegex, `${assetPath} MIME mismatch`);
    }

    // Verify clean-URL legal pages (/privacy and /terms)
    const privacyRes = await fetch(`${base}/privacy`);
    assert.equal(privacyRes.status, 200);
    assert.match(privacyRes.headers.get('content-type') || '', /text\/html/);
    const privacyHtml = await privacyRes.text();
    assert.match(privacyHtml, /<h1 class="legal-title">Privacy Policy<\/h1>/);
    assert.match(privacyHtml, /support@tyson\.software/);
    assert.match(privacyHtml, /og-1200x630\.png/);
    assert.doesNotMatch(privacyHtml, /id="footer-email-link"/);
    assert.match(privacyHtml, /id="footer-support-link" href="mailto:support@tyson\.software"/);

    const termsRes = await fetch(`${base}/terms`);
    assert.equal(termsRes.status, 200);
    assert.match(termsRes.headers.get('content-type') || '', /text\/html/);
    const termsHtml = await termsRes.text();
    assert.match(termsHtml, /<h1 class="legal-title">Terms of Service<\/h1>/);
    assert.match(termsHtml, /support@tyson\.software/);
    assert.match(termsHtml, /og-1200x630\.png/);
    assert.doesNotMatch(termsHtml, /id="footer-email-link"/);
    assert.match(termsHtml, /id="footer-support-link" href="mailto:support@tyson\.software"/);

    // Verify static crawl metadata (/robots.txt and /sitemap.xml)
    const robotsRes = await fetch(`${base}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get('content-type') || '', /^text\/plain\b/);
    const robotsTxt = await robotsRes.text();
    assert.equal(
      robotsTxt.trim(),
      'User-agent: *\nAllow: /\nSitemap: https://tyson.software/sitemap.xml'
    );

    const sitemapRes = await fetch(`${base}/sitemap.xml`);
    assert.equal(sitemapRes.status, 200);
    assert.match(sitemapRes.headers.get('content-type') || '', /^application\/xml\b/);
    const sitemapXml = await sitemapRes.text();
    assert.match(sitemapXml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(sitemapXml, /<loc>https:\/\/tyson\.software\/<\/loc>/);
    assert.match(sitemapXml, /<loc>https:\/\/tyson\.software\/privacy<\/loc>/);
    assert.match(sitemapXml, /<loc>https:\/\/tyson\.software\/terms<\/loc>/);

    const sundayIcon = await fetch(`${base}/assets/apps/sunday-voice/icon.svg`);
    const sundaySvg = await sundayIcon.text();
    assert.match(sundaySvg, /M709\.7 625\.5/);
    assert.match(sundaySvg, /M389\.7 634\.5/);
    assert.match(sundaySvg, /translate\(511\.5 477\.5\) scale\(1\.25\) translate\(-511\.5 -477\.5\)/);
    assert.doesNotMatch(sundaySvg, /M807\.9 707\.0/);
    assert.doesNotMatch(sundaySvg, /M295\.9 713\.0/);

    const signup = await fetch(`${base}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'integration@example.com', app: 'sunday-voice' }),
    });
    assert.equal(signup.status, 200);
    assert.equal(signup.headers.get('x-ratelimit-limit'), '5');
    assert.equal(signup.headers.get('x-ratelimit-remaining'), '4');
    const json = await signup.json();
    assert.equal(json.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
