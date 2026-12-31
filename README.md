# Tyson Software

The official studio showcase website for **Tyson Software** (`https://tyson.software`) by Tyson Williams—featuring interactive previews for three focused Expo apps for web, iOS, and Android:

- **[Lyria Journal](https://lyria-journal.com)** — AI musical journal that turns personal entries into custom vocal or instrumental songs.
- **[Sunday Voice](https://sundayvoice.app)** — Interactive vocal training crafted for uplifting music, with a 3-step voice check, live Pitch Highway, and custom songs tailored to your natural key.
- **[Just Don't Blunder](https://justdontblunder.com)** — Free chess blunder-prevention trainer with interactive puzzles and zero sign-up friction.

The showcase also includes a compact **Studio Operations** section highlighting how Tyson Software uses **Grok Bot** behind the scenes to run business/billing infrastructure, release operations, and strategy/growth.

## Stack & Structure

Pure HTML, Vanilla CSS, and Vanilla ES Modules—zero frontend framework bloat—paired with a reusable Node.js Vercel Serverless Function (`api/waitlist.js`, kept ready for future app launches):

```text
tysonsoftware/
├── index.html                  # Semantic markup, SEO & Open Graph tags, JSON-LD
├── 404.html                    # Branded not-found page for unknown URLs
├── privacy.html                # Studio-wide Privacy Policy (/privacy)
├── terms.html                  # Studio-wide Terms of Service (/terms)
├── robots.txt                  # Crawler directives & sitemap reference
├── sitemap.xml                 # XML sitemap for /, /privacy, and /terms
├── styles/
│   ├── tokens.css              # Dark Editorial Craft Studio palette & per-app accent worlds
│   ├── base.css                # Reset, film-grain texture, typography & scroll reveals
│   ├── components.css          # Header, hero, directory rail, chapters, ethos, studio ops & footer
│   └── previews.css            # Interactive stages for Lyria Journal, Sunday Voice, and JDB
├── scripts/
│   ├── main.js                 # Navigation, mobile drawer, hero spotlight & reveals
│   ├── chess-preview.js        # Hand-verified interactive chess blunder trainer (3 puzzles)
│   ├── lyria-preview.js        # Mood switcher, Canvas 2D waveform & Web Audio chord preview
│   └── sunday-preview.js       # Interactive vocal Pitch Highway canvas & guided demo
├── api/
│   └── waitlist.js             # Reusable Vercel Node.js Function for future app waitlists
├── assets/
│   ├── favicon.ico                       # Multi-size Tyson Software ICO favicon
│   ├── favicon-32.png                    # 32×32 PNG favicon
│   ├── icon.svg                          # Vector Tyson Software T-bolt app icon
│   ├── apple-touch-icon.png              # 180×180 iOS home screen icon
│   ├── icon-192.png                      # 192×192 PWA icon
│   ├── icon-512.png                      # 512×512 PWA & JSON-LD organization icon
│   ├── mark-transparent.svg              # Transparent T-bolt mark for header & footer
│   ├── og-1200x630.png                   # 1200×630 Open Graph & Twitter share image
│   ├── site.webmanifest                  # Web app manifest referencing 192 & 512 icons
│   └── apps/
│       ├── lyria-journal/icon.svg        # Lyria Journal app icon
│       ├── sunday-voice/icon.svg         # Sunday Voice app icon
│       └── just-dont-blunder/icon-512.png # Just Don't Blunder app icon
├── tests/
│   └── waitlist.test.mjs       # Automated unit & HTTP integration tests
├── dev-server.mjs              # Local static + /api/waitlist preview server
└── vercel.json                 # Clean URLs, Fluid Compute, caching & security headers
```

## Local Development & Tests

```bash
npm install
npm run dev       # Serves site + /api/waitlist at http://localhost:3000
npm run check     # Syntax-checks all client and API ES modules
npm test          # Runs waitlist unit + HTTP integration tests
```

## Deploying to Vercel & Configuring Waitlist Storage

Deploy directly to Vercel from this repository (`vercel --prod` or via Vercel Git integration). `api/waitlist.js` enforces per-IP rate limiting (5 requests per 10 minutes by default, backed by in-memory state + Vercel Runtime Cache, overridable via `WAITLIST_RATE_LIMIT_MAX` / `WAITLIST_RATE_LIMIT_WINDOW_MS`), logs PII-free status events without subscriber emails when unconfigured, and persists signups when you configure any of these optional environment variables in Vercel Project Settings:

| Option | Environment Variables | Behavior |
| :--- | :--- | :--- |
| **Resend** | `RESEND_API_KEY` *(plus optional `RESEND_AUDIENCE_ID`, `WAITLIST_NOTIFY_EMAIL`, `RESEND_FROM_EMAIL`)* | Adds contact to a Resend Audience or emails `tyson@tyson.software` on each signup |
| **Supabase** | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` *(optional `SUPABASE_WAITLIST_TABLE`, default `waitlist_signups`)* | Inserts `{ email, app, source, created_at }` via Supabase REST API |
| **Webhook** | `WAITLIST_WEBHOOK_URL` | POSTs JSON `{ event, app, email, source, timestamp }` to Slack, Discord, Zapier, Make, or n8n |

### Vercel Custom Metrics

`api/waitlist.js` emits two Custom Metrics via `@vercel/functions`:
- `waitlist.signup` (counter, tagged with `outcome`, `app`, `sink`)
- `waitlist.duration_ms` (latency in ms, tagged with `outcome`, `sink`)
