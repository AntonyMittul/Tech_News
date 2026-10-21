"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useState,
  useRef,
  useDeferredValue,
} from "react";
import Link from "next/link";
import {
  Search,
  ExternalLink,
  CircleAlert,
  Inbox,
  Loader2,
  RefreshCw,
  Bookmark,
  BookmarkCheck,
  X,
  Clock,
  LayoutGrid,
  List,
} from "lucide-react";

import {
  PreferenceArticle,
  preferenceKeys,
  readPreference,
  writePreference,
} from "@/lib/preferences";

// ─── Types ───────────────────────────────────────────────────────────────────

type Article = {
  id: string;
  slug: string;
  title: string;
  url: string;
  sourceName: string;
  sourceSlug: string;
  publishedAt: string;
  imageUrl: string | null;
  description: string | null;
  summary: string | null;
  readTimeMinutes: number | null;
  categories: string[];
};

// Subset used by card components — excludes API-only fields like sourceSlug
type CardArticle = Omit<Article, "sourceSlug">;

type ArticlesResponse = {
  articles: Article[];
  page: number;
  limit: number;
  hasMore: boolean;
};

type Category = {
  id: string;
  name: string;
  slug: string;
  articleCount: number;
};

type ViewMode = "grid" | "list";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function timeAgo(value: string) {
  const seconds = Math.floor((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" }).format(
    new Date(value)
  );
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonCard({ view }: { view: ViewMode }) {
  if (view === "list") {
    return (
      <div className="animate-pulse flex gap-4 border border-[var(--line)] bg-[var(--panel)] p-4">
        <div className="w-24 h-16 shrink-0 bg-[var(--panel-raised)]" />
        <div className="flex-1 space-y-2">
          <div className="h-2.5 w-1/4 bg-[var(--panel-raised)]" />
          <div className="h-4 w-3/4 bg-[var(--panel-raised)]" />
          <div className="h-3 w-full bg-[var(--panel-raised)]" />
        </div>
      </div>
    );
  }
  return (
    <div className="animate-pulse border border-[var(--line)] bg-[var(--panel)] overflow-hidden">
      <div className="aspect-video bg-[var(--panel-raised)]" />
      <div className="p-4 space-y-2">
        <div className="h-2.5 w-1/3 bg-[var(--panel-raised)]" />
        <div className="h-4 w-full bg-[var(--panel-raised)]" />
        <div className="h-4 w-4/5 bg-[var(--panel-raised)]" />
        <div className="h-3 w-full bg-[var(--panel-raised)]" />
        <div className="h-3 w-2/3 bg-[var(--panel-raised)]" />
      </div>
    </div>
  );
}

function LoadingSkeletons({ view }: { view: ViewMode }) {
  return (
    <div
      role="status"
      aria-label="Loading articles"
      aria-busy="true"
      className={
        view === "grid"
          ? "grid gap-4 sm:grid-cols-2"
          : "space-y-3"
      }
    >
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <SkeletonCard key={i} view={view} />
      ))}
    </div>
  );
}

// ─── Fallback Image ──────────────────────────────────────────────────────────

function ArticleThumbnail({
  imageUrl,
  title,
  className = "",
}: {
  imageUrl: string | null;
  title: string;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const showImage = imageUrl && !imgError;

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#0a1828] via-[#061520] to-[#050e1a] ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2">
          <span className="text-[var(--cyan)]/20 font-mono text-2xl font-bold select-none">
            BB
          </span>
          <span className="text-[var(--muted)] font-mono text-[9px] uppercase tracking-widest text-center line-clamp-2 px-2">
            {title.slice(0, 40)}
          </span>
        </div>
      )}
      {/* Subtle overlay for text readability on images */}
      {showImage && (
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--background)]/60 to-transparent" />
      )}
    </div>
  );
}

// ─── Bookmark Button ──────────────────────────────────────────────────────────

function InlineBookmark({ article }: { article: PreferenceArticle }) {
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const sync = () =>
      setSaved(
        readPreference<PreferenceArticle[]>(preferenceKeys.bookmarks, []).some(
          (item) => item.id === article.id
        )
      );
    sync();
    window.addEventListener("signal-preferences-changed", sync);
    return () => window.removeEventListener("signal-preferences-changed", sync);
  }, [article.id]);

  function toggle(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const bookmarks = readPreference<PreferenceArticle[]>(
      preferenceKeys.bookmarks,
      []
    );
    const next = saved
      ? bookmarks.filter((item) => item.id !== article.id)
      : [...bookmarks.filter((item) => item.id !== article.id), article];
    writePreference(preferenceKeys.bookmarks, next);
    setSaved(!saved);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={saved}
      aria-label={saved ? "Remove bookmark" : "Bookmark article"}
      title={saved ? "Remove bookmark" : "Bookmark"}
      className="focus-ring p-1.5 text-[var(--muted)] hover:text-[var(--cyan)] transition-colors"
    >
      {saved ? (
        <BookmarkCheck className="w-4 h-4 text-[var(--cyan)]" />
      ) : (
        <Bookmark className="w-4 h-4" />
      )}
    </button>
  );
}

// ─── Grid Card ───────────────────────────────────────────────────────────────

function GridCard({
  article,
  isRead,
  onRead,
}: {
  article: CardArticle;
  isRead: boolean;
  onRead: (id: string) => void;
}) {
  const hasSummary =
    article.summary && !article.summary.startsWith("Read the original source");
  const blurb = hasSummary ? article.summary : article.description;

  return (
    <article
      className={`group flex flex-col border bg-[var(--panel)] overflow-hidden transition-all duration-200 hover:border-[var(--cyan)]/40 hover:shadow-[0_4px_20px_rgba(0,240,255,0.08)] ${
        isRead
          ? "border-[var(--line)]/50 opacity-70"
          : "border-[var(--line)]"
      }`}
    >
      {/* Thumbnail — 16:9 */}
      <Link
        href={`/articles/${article.slug}`}
        onClick={() => onRead(article.id)}
        tabIndex={-1}
        aria-hidden="true"
      >
        <ArticleThumbnail
          imageUrl={article.imageUrl}
          title={article.title}
          className="aspect-video w-full"
        />
      </Link>

      {/* Body */}
      <div className="flex flex-col flex-1 p-4 gap-3">
        {/* Meta row */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em]">
          {article.categories[0] && (
            <span className="border border-[var(--cyan)]/30 bg-[var(--cyan)]/5 text-[var(--cyan)] px-1.5 py-0.5">
              {article.categories[0]}
            </span>
          )}
          <span className="text-[var(--muted)]">{article.sourceName}</span>
          <span className="text-[var(--muted)] ml-auto">{timeAgo(article.publishedAt)}</span>
        </div>

        {/* Headline */}
        <h2 className="text-sm font-semibold leading-snug text-[var(--foreground)] line-clamp-3 group-hover:text-[var(--cyan)] transition-colors">
          <Link
            href={`/articles/${article.slug}`}
            onClick={() => onRead(article.id)}
            className="focus-ring"
          >
            {article.title}
          </Link>
        </h2>

        {/* Summary / description */}
        {blurb && (
          <p className="text-xs leading-relaxed text-[var(--muted)] line-clamp-3 flex-1">
            {hasSummary && (
              <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--cyan)]/60 mr-1">
                AI·
              </span>
            )}
            {blurb}
          </p>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] mt-auto">
          <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--muted)]">
            {article.readTimeMinutes ? `${article.readTimeMinutes} min` : "—"}
          </span>
          <div className="flex items-center gap-1">
            <InlineBookmark article={article} />
            <a
              href={article.url}
              target="_blank"
              rel="noreferrer"
              aria-label="Open original source"
              title="Original source"
              className="focus-ring p-1.5 text-[var(--muted)] hover:text-[var(--cyan)] transition-colors"
              onClick={() => onRead(article.id)}
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

// ─── List Card ───────────────────────────────────────────────────────────────

function ListCard({
  article,
  isRead,
  onRead,
}: {
  article: CardArticle;
  isRead: boolean;
  onRead: (id: string) => void;
}) {
  const hasSummary =
    article.summary && !article.summary.startsWith("Read the original source");
  const blurb = hasSummary ? article.summary : article.description;

  return (
    <article
      className={`group flex gap-3 border bg-[var(--panel)] p-3 transition-all duration-200 hover:border-[var(--cyan)]/40 hover:shadow-[0_2px_12px_rgba(0,240,255,0.06)] ${
        isRead
          ? "border-[var(--line)]/50 opacity-70"
          : "border-[var(--line)]"
      }`}
    >
      {/* Thumbnail */}
      <Link
        href={`/articles/${article.slug}`}
        onClick={() => onRead(article.id)}
        tabIndex={-1}
        aria-hidden="true"
        className="shrink-0"
      >
        <ArticleThumbnail
          imageUrl={article.imageUrl}
          title={article.title}
          className="w-24 h-16"
        />
      </Link>

      {/* Content */}
      <div className="flex flex-col flex-1 min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em]">
          {article.categories[0] && (
            <span className="border border-[var(--cyan)]/30 bg-[var(--cyan)]/5 text-[var(--cyan)] px-1.5 py-0.5">
              {article.categories[0]}
            </span>
          )}
          <span className="text-[var(--muted)]">{article.sourceName}</span>
          <span className="text-[var(--muted)] flex items-center gap-1">
            <Clock className="w-2.5 h-2.5 inline" />
            {timeAgo(article.publishedAt)}
          </span>
        </div>

        <h2 className="text-sm font-semibold leading-snug text-[var(--foreground)] line-clamp-2 group-hover:text-[var(--cyan)] transition-colors">
          <Link
            href={`/articles/${article.slug}`}
            onClick={() => onRead(article.id)}
            className="focus-ring"
          >
            {article.title}
          </Link>
        </h2>

        {blurb && (
          <p className="text-xs leading-relaxed text-[var(--muted)] line-clamp-2 hidden sm:block">
            {hasSummary && (
              <span className="font-mono text-[9px] uppercase tracking-widest text-[var(--cyan)]/60 mr-1">
                AI·
              </span>
            )}
            {blurb}
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-col items-end justify-between shrink-0">
        <InlineBookmark article={article} />
        <a
          href={article.url}
          target="_blank"
          rel="noreferrer"
          aria-label="Open original source"
          title="Original source"
          className="focus-ring p-1.5 text-[var(--muted)] hover:text-[var(--cyan)] transition-colors"
          onClick={() => onRead(article.id)}
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </article>
  );
}

// ─── Main NewsFeed ────────────────────────────────────────────────────────────

export function NewsFeed() {
  // Articles state
  const [articles, setArticles] = useState<Article[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & search
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const deferredQuery = useDeferredValue(submittedQuery);
  const [activeCategory, setActiveCategory] = useState<string>("");

  // Categories
  const [categories, setCategories] = useState<Category[]>([]);

  // View state
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [savedOnly, setSavedOnly] = useState(false);
  const [hideRead, setHideRead] = useState(false);

  // Preferences
  const [readIds, setReadIds] = useState<string[]>([]);
  const [savedArticles, setSavedArticles] = useState<PreferenceArticle[]>([]);

  // Refresh state
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  // ── Load categories once ──────────────────────────────────────────────────
  useEffect(() => {
    fetch("/api/categories")
      .then((res) => res.json())
      .then((data: { categories: Category[] }) =>
        setCategories(data.categories.filter((c) => c.articleCount > 0))
      )
      .catch(() => {});
  }, []);

  // ── Sync preferences ──────────────────────────────────────────────────────
  useEffect(() => {
    const sync = () => {
      setReadIds(readPreference<string[]>(preferenceKeys.read, []));
      setSavedArticles(
        readPreference<PreferenceArticle[]>(preferenceKeys.bookmarks, [])
      );
      setHideRead(readPreference<boolean>(preferenceKeys.hideRead, false));
    };
    sync();
    window.addEventListener("signal-preferences-changed", sync);
    return () => window.removeEventListener("signal-preferences-changed", sync);
  }, []);

  // ── Toggle saved from header button ──────────────────────────────────────
  useEffect(() => {
    const toggle = () => setSavedOnly((c) => !c);
    window.addEventListener("signal-toggle-saved", toggle);
    return () => window.removeEventListener("signal-toggle-saved", toggle);
  }, []);

  // ── Fetch articles ────────────────────────────────────────────────────────
  const loadArticles = useCallback(
    async (nextPage: number, append = false) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          page: String(nextPage),
          limit: "20",
        });
        if (deferredQuery) params.set("q", deferredQuery);
        if (activeCategory) params.set("category", activeCategory);

        const res = await fetch(`/api/articles?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!res.ok) throw new Error("The live feed could not be loaded.");
        const data = (await res.json()) as ArticlesResponse;

        // Deduplicate when appending
        setArticles((current) => {
          if (!append) return data.articles;
          const existingIds = new Set(current.map((a) => a.id));
          return [
            ...current,
            ...data.articles.filter((a) => !existingIds.has(a.id)),
          ];
        });
        setPage(data.page);
        setHasMore(data.hasMore);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "The live feed could not be loaded."
        );
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [deferredQuery, activeCategory]
  );

  // ── Initial load + reload on filter change ────────────────────────────────
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadArticles(1).then(() => setLastSyncedAt(new Date()));
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadArticles]);

  // ── Periodic polling (5 min) + focus ─────────────────────────────────────
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadArticles(1).then(() => setLastSyncedAt(new Date()));
      }
    }, 5 * 60 * 1000);

    const onFocus = () =>
      void loadArticles(1).then(() => setLastSyncedAt(new Date()));
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadArticles]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmittedQuery(query.trim());
    setSavedOnly(false);
  };

  const handleClearSearch = () => {
    setQuery("");
    setSubmittedQuery("");
  };

  const handleCategoryChange = (slug: string) => {
    setActiveCategory((prev) => (prev === slug ? "" : slug));
    setSavedOnly(false);
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await loadArticles(1);
    setLastSyncedAt(new Date());
    setRefreshing(false);
  };

  const handleRead = (id: string) => {
    const next = readIds.includes(id) ? readIds : [...readIds, id];
    setReadIds(next);
    writePreference(preferenceKeys.read, next);
  };

  // ── Visible articles (client-side saved/read filters) ─────────────────────
  const sourceArticles = savedOnly ? savedArticles : articles;
  const visibleArticles = sourceArticles.filter(
    (a) => !hideRead || !readIds.includes(a.id)
  );

  const isFiltered = !!(deferredQuery || activeCategory || savedOnly);

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <section id="news-feed" className="space-y-4">
      {/* ── Toolbar ── */}
      <div className="space-y-3">
        {/* Row 1: Search */}
        <form
          className="flex gap-2"
          onSubmit={handleSearchSubmit}
          role="search"
        >
          <label className="sr-only" htmlFor="news-search">
            Search technology news
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--muted)]" />
            <input
              id="news-search"
              type="search"
              className="focus-ring w-full border border-[var(--line)] bg-[var(--panel)] pl-9 pr-8 py-2.5 font-mono text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--cyan)]/50 focus:bg-[var(--panel-raised)]"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search headlines and topics…"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="focus-ring border border-[var(--cyan)]/60 bg-[var(--cyan)]/10 text-[var(--cyan)] hover:bg-[var(--cyan)]/20 px-4 py-2.5 font-mono text-[10px] font-bold uppercase tracking-widest transition-colors"
          >
            Search
          </button>
        </form>

        {/* Row 2: Category chips + View/Sort controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* All / Saved toggle */}
          <button
            type="button"
            onClick={() => setSavedOnly(false)}
            className={`focus-ring border px-3 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors ${
              !savedOnly
                ? "border-[var(--cyan)] bg-[var(--cyan)]/10 text-[var(--cyan)]"
                : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--cyan)]/50 hover:text-[var(--foreground)]"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setSavedOnly(true)}
            className={`focus-ring border px-3 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors ${
              savedOnly
                ? "border-[var(--cyan)] bg-[var(--cyan)]/10 text-[var(--cyan)]"
                : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--cyan)]/50 hover:text-[var(--foreground)]"
            }`}
          >
            Saved
          </button>

          {/* Separator */}
          <div className="h-4 w-px bg-[var(--line)] mx-1" />

          {/* Category chips */}
          {categories.slice(0, 8).map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => handleCategoryChange(cat.slug)}
              className={`focus-ring border px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors ${
                activeCategory === cat.slug
                  ? "border-[var(--cyan)] bg-[var(--cyan)]/10 text-[var(--cyan)]"
                  : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--cyan)]/40 hover:text-[var(--foreground)]"
              }`}
            >
              {cat.name}
            </button>
          ))}

          {/* Spacer */}
          <div className="flex-1" />

          {/* Hide read toggle */}
          <button
            type="button"
            onClick={() => {
              const next = !hideRead;
              setHideRead(next);
              writePreference(preferenceKeys.hideRead, next);
            }}
            className={`focus-ring border px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest transition-colors hidden sm:block ${
              hideRead
                ? "border-[var(--amber)] bg-[var(--amber)]/10 text-[var(--amber)]"
                : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--line)] hover:text-[var(--foreground)]"
            }`}
          >
            {hideRead ? "Show read" : "Hide read"}
          </button>

          {/* View mode */}
          <div className="flex border border-[var(--line)]">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={`focus-ring p-1.5 transition-colors ${
                viewMode === "grid"
                  ? "bg-[var(--panel-raised)] text-[var(--cyan)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`focus-ring p-1.5 border-l border-[var(--line)] transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--panel-raised)] text-[var(--cyan)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 3: Status bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
          <div className="flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-widest">
            <span className="flex items-center gap-1.5 text-[var(--foreground)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--cyan)] animate-pulse" />
              {savedOnly
                ? "Saved Articles"
                : isFiltered
                ? "Filtered Feed"
                : "Latest Signals"}
            </span>
            <span className="text-[var(--muted)] hidden sm:inline">·</span>
            <span className="text-[var(--muted)] hidden sm:inline">
              Auto-syncs every 3h
            </span>
          </div>

          <div className="flex items-center gap-3">
            {lastSyncedAt && (
              <span className="hidden md:inline font-mono text-[9px] uppercase tracking-widest text-[var(--muted)]">
                Synced {lastSyncedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}

            {/* Active filter badges */}
            {deferredQuery && (
              <span className="flex items-center gap-1 border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5 font-mono text-[9px] text-[var(--muted)]">
                "{deferredQuery}"
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Remove search filter"
                  className="hover:text-[var(--foreground)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {activeCategory && (
              <span className="flex items-center gap-1 border border-[var(--line)] bg-[var(--panel)] px-2 py-0.5 font-mono text-[9px] text-[var(--muted)]">
                {categories.find((c) => c.slug === activeCategory)?.name ?? activeCategory}
                <button
                  type="button"
                  onClick={() => setActiveCategory("")}
                  aria-label="Remove category filter"
                  className="hover:text-[var(--foreground)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={loading || refreshing}
              title="Refresh feed"
              className="focus-ring flex items-center gap-1.5 border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-[var(--muted)] hover:border-[var(--cyan)]/50 hover:text-[var(--cyan)] transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {refreshing ? "Syncing…" : "Refresh"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Error ── */}
      {error && (
        <div
          className="flex items-start gap-4 border border-[var(--pink)]/40 bg-[var(--pink)]/5 p-5"
          role="alert"
        >
          <CircleAlert className="w-5 h-5 text-[var(--pink)] shrink-0 mt-0.5" />
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-[var(--pink)]">
              Feed error
            </p>
            <p className="mt-1.5 text-sm text-[var(--foreground)]">{error}</p>
            <button
              type="button"
              onClick={() => void loadArticles(1)}
              className="focus-ring mt-3 border border-[var(--pink)]/40 hover:bg-[var(--pink)]/10 px-4 py-1.5 font-mono text-[10px] uppercase tracking-widest text-[var(--pink)] transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* ── Loading ── */}
      {loading && !error && <LoadingSkeletons view={viewMode} />}

      {/* ── Empty state ── */}
      {!loading && !error && visibleArticles.length === 0 && (
        <div className="flex flex-col items-center justify-center border border-dashed border-[var(--line)] bg-[var(--panel)]/40 p-16 text-center">
          <Inbox className="w-10 h-10 text-[var(--cyan)]/40 mb-5" />
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--cyan)]">
            No results
          </p>
          <h2 className="mt-3 text-xl font-semibold text-[var(--foreground)]">
            {savedOnly
              ? "No saved articles yet."
              : hideRead
              ? "All articles are marked read."
              : isFiltered
              ? "No articles match your filters."
              : "The feed is empty."}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
            {savedOnly
              ? "Bookmark an article to see it here."
              : isFiltered
              ? "Try adjusting your search or category filters."
              : "Articles will appear once ingestion runs."}
          </p>
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                handleClearSearch();
                setActiveCategory("");
                setSavedOnly(false);
              }}
              className="focus-ring mt-4 border border-[var(--line)] hover:border-[var(--cyan)]/50 px-4 py-2 font-mono text-[10px] uppercase tracking-widest text-[var(--muted)] hover:text-[var(--cyan)] transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* ── Article grid / list ── */}
      {!loading && !error && visibleArticles.length > 0 && (
        <>
          <div
            className={
              viewMode === "grid"
                ? "grid gap-4 sm:grid-cols-2"
                : "space-y-2"
            }
          >
            {visibleArticles.map((article) =>
              viewMode === "grid" ? (
                <GridCard
                  key={article.id}
                  article={article}
                  isRead={readIds.includes(article.id)}
                  onRead={handleRead}
                />
              ) : (
                <ListCard
                  key={article.id}
                  article={article}
                  isRead={readIds.includes(article.id)}
                  onRead={handleRead}
                />
              )
            )}
          </div>

          {/* Load more */}
          {hasMore && !savedOnly && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadArticles(page + 1, true)}
              className="focus-ring mt-4 flex w-full items-center justify-center gap-2 border border-[var(--line)] bg-[var(--panel)] py-3 font-mono text-[10px] uppercase tracking-widest text-[var(--muted)] hover:border-[var(--cyan)]/40 hover:text-[var(--cyan)] transition-colors disabled:opacity-50"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading…
                </>
              ) : (
                "Load more"
              )}
            </button>
          )}
        </>
      )}
    </section>
  );
}
