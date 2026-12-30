import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createDevServer } from '../dev-server.mjs';

test('unknown URLs return the branded 404 page with HTTP 404', async () => {
  const server = createDevServer({ quiet: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    for (const missingPath of ['/this-page-does-not-exist', '/a/b', '/missing/nested/path']) {
      const res = await fetch(`${base}${missingPath}`);
      assert.equal(res.status, 404, `${missingPath} should return 404`);
      assert.match(res.headers.get('content-type') || '', /text\/html/);
      const html = await res.text();
      assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
      assert.match(html, /This page isn't in the build\./);
      assert.match(html, /href="\/"[^>]*>[\s\S]*Back to home/);
      assert.match(html, /href="\/styles\/tokens\.css"/);
      assert.match(html, /href="\/styles\/base\.css"/);
      assert.match(html, /href="\/styles\/components\.css"/);
      assert.match(html, /src="\/assets\/mark-transparent\.svg"/);
      assert.match(html, /src="\/scripts\/main\.js"/);
      assert.doesNotMatch(html, /href="styles\//);
      assert.doesNotMatch(html, /src="assets\//);
    }

    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);

    const privacy = await fetch(`${base}/privacy`);
    assert.equal(privacy.status, 200);

    const css = await fetch(`${base}/styles/components.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type') || '', /text\/css/);

    const mark = await fetch(`${base}/assets/mark-transparent.svg`);
    assert.equal(mark.status, 200);

    const sitemap = await fs.readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
    assert.doesNotMatch(sitemap, /404/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
