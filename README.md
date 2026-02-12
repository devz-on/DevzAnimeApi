# DevzAnime API (HiAnime Migration)

A legacy-compatible anime scraper API originally built for GogoAnime, now migrated to **HiAnime** scraping (inspired by [yahyaMomin/hianime-API](https://github.com/yahyaMomin/hianime-API)).

> ⚠️ Educational use only. You are responsible for legal compliance with site terms and local laws.

## What changed

- Core scraping source moved from dead GogoAnime source to **HiAnime**.
- Existing route usage is intentionally preserved as much as possible:
  - `/search/{query}`
  - `/anime/{id}`
  - `/episode/{id}`
  - `/download/{id}`
  - `/recent/{page}`
  - `/gogoPopular/{page}` (kept route name for backward compatibility)
  - `/home`, `/recommendations/{query}`, `/upcoming/{page}`
- Homepage documentation (root route `/`) updated to reflect migrated backend.
- Deployment keeps **Cloudflare Workers** support and now includes **Vercel Edge** compatibility.

## Base behavior

Responses still use the same wrapper shape:

```json
{
  "results": {}
}
```

## Routes

- `GET /home` → home payload (legacy keys preserved, powered by HiAnime home sections)
- `GET /search/{query}?page=1` → search anime
- `GET /anime/{id}` → anime details + episode identifiers
- `GET /episode/{id}` → episode stream/server data
- `GET /download/{id}` → compatibility alias for episode server links
- `GET /recent/{page}` → recently updated anime
- `GET /recommendations/{query}` → recommendations from HiAnime anime detail page
- `GET /gogoPopular/{page}` → popular list (legacy route name)
- `GET /upcoming/{page}` → top-upcoming list from HiAnime

## Deploy: Cloudflare Workers (primary)

1. Install deps:

```bash
npm install
```

2. Login & deploy:

```bash
npx wrangler login
npx wrangler deploy
```

## Deploy: Vercel Edge

This repo now contains:

- `api/index.js` (Edge wrapper)
- `vercel.json` (routes all requests to edge handler)

Deploy:

```bash
npm i -g vercel
vercel
```

## Notes

- This project is still scraper-based and may break if source markup changes.
- If HiAnime changes internals, update `src/hianime.js` selectors/endpoints.
