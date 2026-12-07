


Upload a price chart → AI returns Long / Short / Hold with trend, momentum, support/resistance and invalidation levels.

## Quick start

```bash
cp .env.example .env.local
# fill in your API key(s) and MongoDB URI
npm install
npm run dev
```

## Switching AI providers

Set `AI_PROVIDER` in `.env.local`:

| Value | Key needed | Notes |
|-------|-----------|-------|
| `claude` (default) | `ANTHROPIC_API_KEY` | Recommended. Get at console.anthropic.com |
| `gemini` | `GEMINI_API_KEY` | Get at aistudio.google.com · free tier available |

Change the model with `ANTHROPIC_MODEL` or `GEMINI_MODEL`. The page footer shows which provider is active.

## MongoDB

- **Atlas (hosted):** Create a free M0 cluster, add a database user, copy the connection string.
- **Local:** `mongodb://127.0.0.1:27017` with MongoDB running.

Scans expire after 90 days. Images are never stored.

## Free-scan limits

- 3 scans per visitor (cookie-based), set with `FREE_SCANS`
- 15 per IP per day, set with `IP_DAILY_LIMIT`

## Tests

```bash
npm test
```

## Disclaimer

Not investment advice. For educational and informational purposes only.
