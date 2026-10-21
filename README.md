# ByteBrief — Tech Intelligence Feed

> A focused, distraction-free technology news dashboard that aggregates real articles from configured providers, enriches them with AI-generated summaries, and delivers a clean live reading experience.

**Live:** [https://tech-news-fawn-ten.vercel.app](https://tech-news-fawn-ten.vercel.app)

---

## What is ByteBrief?

ByteBrief is a personal technology news aggregation platform. Instead of opening multiple news websites, ByteBrief pulls articles from real sources — Hacker News, TheNewsAPI, and others — into a single PostgreSQL database, runs each article through Google Gemini to produce concise summaries and key points, and surfaces the most relevant stories in a clean dashboard.

The feed updates automatically every 3 hours via a GitHub Actions workflow. There is no algorithm, no tracking, and no sponsored content — only real, provider-backed articles about technology and AI.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack) |
| Language | TypeScript |
| Database | PostgreSQL · Neon (production) · Docker (local) |
| ORM | Drizzle ORM |
| Styling | Tailwind CSS v4 |
| AI Enrichment | Google Gemini Flash-Lite |
| Testing | Vitest (unit) · Playwright (E2E) |
| Deployment | Vercel |
| Scheduled Refresh | GitHub Actions (every 3 hours) |

---

## Features

### Feed Dashboard
- **Two-column grid** on desktop, single column on mobile
- **List view** toggle for compact, scannable layout
- **16:9 article thumbnails** with `object-fit: cover` and a branded fallback for missing images
- **Category filter chips** — filter articles by topic (AI, Cloud, Security, etc.)
- **All / Saved views** — browse all articles or only your bookmarked ones
- **Hide read** toggle — dismiss articles you've already opened
- **Live status bar** — shows last sync time and auto-refresh indicator
- **Manual refresh** button — fetches the latest articles on demand
- **Load more** pagination — appends new articles without resetting the feed

### Article Cards
- Category label, source name, and relative timestamp (e.g. "2h ago")
- Headline clamped to prevent layout breakage
- AI-generated summary (labeled `AI·`) when available; falls back to the source description
- Reading time estimate, bookmark button, and direct link to the original source
- Read articles are visually dimmed to make unread ones stand out

### Bookmarks
- Save any article with one click
- Bookmarks are persisted in the browser's `localStorage` — no account required
- Saved articles are accessible from both the feed toolbar and the header button

### Automated Ingestion Pipeline
- Fetches articles from Hacker News and TheNewsAPI on a 3-hour schedule
- Runs each article through Gemini to generate a summary, key points, and a "why it matters" paragraph
- Filters out low-quality content (deals, sponsored posts, buying guides, job listings)
- Deduplicates articles by URL before inserting into the database
- Stores enriched articles in PostgreSQL with full metadata: title, description, image, categories, tags, reading time, and source

### Auto-Refresh Architecture
The feed stays current through two complementary mechanisms:

1. **GitHub Actions** — runs `POST /api/cron/refresh` every 3 hours, triggering a full ingestion and enrichment cycle
2. **On-request background check** — when the frontend calls `GET /api/articles`, the server checks whether the last ingestion run is older than 3 hours and silently triggers a background refresh if so

The frontend also polls every 5 minutes and re-fetches on window focus.

---

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── articles/         # GET /api/articles — paginated feed with category filter
│   │   ├── categories/       # GET /api/categories — list of categories with article counts
│   │   ├── cron/
│   │   │   ├── refresh/      # POST /api/cron/refresh — ingestion + enrichment trigger
│   │   │   └── enrich/       # POST /api/cron/enrich — AI enrichment only
│   │   ├── ingestion/run/    # POST — manual ingestion trigger
│   │   └── search/           # GET /api/search — full-text search (API only)
│   ├── articles/[slug]/      # Article detail page
│   ├── globals.css           # Design tokens and global styles
│   ├── layout.tsx            # Root layout with font loading
│   └── page.tsx              # Homepage
├── components/
│   ├── news-feed.tsx         # Main feed component — cards, toolbar, filters, pagination
│   ├── bookmark-button.tsx   # Standalone bookmark button (used on detail page)
│   ├── saved-articles-button.tsx
│   ├── preferences-panel.tsx
│   └── theme-toggle.tsx
├── db/
│   ├── index.ts              # Drizzle DB client
│   ├── schema.ts             # Full database schema
│   └── seed.ts               # Initial source/category seed data
└── lib/
    ├── news.ts               # Article queries (getArticles, getArticleBySlug, getCategories)
    ├── refresh.ts            # triggerAutoRefreshIfStale — background refresh logic
    ├── preferences.ts        # localStorage read/write helpers
    ├── content-quality.ts    # AI summary validation and fallback selection
    └── ingestion/
        ├── providers/
        │   ├── hackernews.ts # Hacker News API adapter
        │   └── thenewsapi.ts # TheNewsAPI adapter
        └── utils.ts          # HTML entity decoding, slug generation
```

---

## Local Development

### Prerequisites
- Node.js v20+
- Docker Desktop (for local PostgreSQL)
- Google Gemini API key — [get one here](https://aistudio.google.com/app/apikey)
- TheNewsAPI key (optional) — [thenewsapi.com](https://www.thenewsapi.com/)

### 1. Clone and install
```bash
git clone https://github.com/AntonyMittul/Tech_News.git
cd Tech_News
npm install
```

### 2. Environment variables
Create a `.env.local` file in the project root:
```env
DATABASE_URL="postgresql://signal:signal@localhost:5433/tech_news"
GEMINI_API_KEY="your-gemini-api-key"
THE_NEWS_API_KEY="your-thenewsapi-key"   # optional
CRON_SECRET="any-random-string"
```

### 3. Start the database
```bash
npm run db:up
```
This starts a PostgreSQL container on port `5433` using Docker Compose.

### 4. Run migrations and seed
```bash
npm run db:migrate   # creates all tables
npm run db:seed      # inserts initial sources and categories
```

### 5. Run the dev server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 6. Populate the feed (first time)
```bash
npm run ingest        # fetch articles from all configured providers
npm run enrich        # run Gemini enrichment on fetched articles
```
After a few seconds, articles will appear in the dashboard.

---

## Deployment (Vercel + Neon)

1. Create a [Neon](https://neon.tech) PostgreSQL database and copy the connection string.
2. Push the repository to GitHub and import it into Vercel.
3. Add the following environment variables in the Vercel dashboard:
   - `DATABASE_URL`
   - `GEMINI_API_KEY`
   - `THE_NEWS_API_KEY`
   - `CRON_SECRET`
4. Deploy. Run migrations against the production database:
   ```bash
   DATABASE_URL="<your-neon-url>" npm run db:migrate
   DATABASE_URL="<your-neon-url>" npm run db:seed
   ```
5. Trigger the first ingestion manually via the Vercel deploy URL:
   ```bash
   curl -X POST https://your-app.vercel.app/api/cron/refresh \
     -H "Authorization: Bearer <CRON_SECRET>"
   ```

### Automated refresh (GitHub Actions)
The repository includes `.github/workflows/refresh.yml`, which calls `/api/cron/refresh` every 3 hours. Add these secrets to your GitHub repository:
- `VERCEL_APP_URL` — your Vercel deployment URL (e.g. `https://tech-news-fawn-ten.vercel.app`)
- `CRON_SECRET` — same value as the Vercel environment variable

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright end-to-end tests |
| `npm run db:up` | Start the local Docker PostgreSQL container |
| `npm run db:down` | Stop the local Docker PostgreSQL container |
| `npm run db:migrate` | Apply all pending Drizzle migrations |
| `npm run db:seed` | Seed sources and categories |
| `npm run ingest` | Fetch articles from all providers |
| `npm run enrich` | Run Gemini enrichment on unenriched articles |

---

## Design

ByteBrief uses a dark navy/black base (`#050914`) with cyan (`#00f0ff`) accents, JetBrains Mono for UI labels and metadata, and Inter for body text. The visual language is intentionally technical — signal-grid background, sharp borders, monospace labels — while keeping reading comfortable with good line-height and text contrast.

Light mode is supported and toggleable from the header.

---

## License

MIT
