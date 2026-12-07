import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { ingestionRuns } from "@/db/schema";
import { backfillMissingImages, backfillMissingPublisherAttribution, runIngestion } from "./ingestion";
import { enrichPendingArticles } from "./ai/enrich-pending";
import type { ProviderName } from "./ingestion/types";

const focusedQueries = [
  '("artificial intelligence" | "new model" | "model release" | GPT | OpenAI | Anthropic | "Google DeepMind" | "Meta AI" | LLM | benchmark | "AI research" | "AI safety")',
  '("open source" | GitHub | Linux | Kubernetes | database | compiler | "programming language" | "cloud infrastructure" | semiconductor | "software engineering")',
  '("data science" | "data scientist" | analytics | statistics | "data platform")',
  '(CVE | "zero-day" | vulnerability | ransomware | "data breach" | cybersecurity | malware)',
  '(acquisition | funding | earnings | regulation | "tech company" | startup | valuation)',
];

type IngestionStatus = {
  provider: ProviderName;
  status: "completed" | "failed" | "skipped";
  fetched?: number;
  inserted?: number;
  skipped?: number;
  duplicates?: number;
  error?: string;
};

export type RefreshResult = {
  status: "completed" | "completed_with_errors";
  startedAt: string;
  completedAt: string;
  ingestion: IngestionStatus[];
  enrichment: { status: "completed" | "failed" | "skipped"; completed: number; failed: number; pending?: number; error?: string };
  images: { status: "completed" | "failed"; attempted: number; updated: number; error?: string };
  attribution: { status: "completed" | "failed"; attempted: number; updated: number; error?: string };
};

async function performRefresh(): Promise<RefreshResult> {
  const startedAt = new Date();
  const lookbackHours = Number(process.env.INGESTION_LOOKBACK_HOURS ?? "48");
  const publishedAfter = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
  const limit = Math.max(Number(process.env.INGESTION_LIMIT ?? "15"), 15);
  const ingestion: IngestionStatus[] = [];

  // 1. Ingest from Hacker News (Free public API, zero authentication required, always live)
  try {
    ingestion.push({ status: "completed", ...(await runIngestion("hacker-news", { limit })) });
  } catch (error) {
    console.error("Hacker News ingestion failed:", error);
    ingestion.push({ provider: "hacker-news", status: "failed", error: error instanceof Error ? error.message : "Unknown ingestion error" });
  }

  // 2. Ingest from TheNewsAPI (If token is available) with broadened AI & tech focus
  const thenewsapiToken = process.env.THENEWSAPI_API_TOKEN ?? process.env.THENEWSAPI_TOKEN;
  if (thenewsapiToken) {
    const combinedQuery = focusedQueries.join(" | ");
    try {
      ingestion.push({ status: "completed", ...(await runIngestion("thenewsapi", { limit: limit * 2, publishedAfter, query: combinedQuery })) });
    } catch (error) {
      console.error("TheNewsAPI ingestion failed:", error);
      ingestion.push({ provider: "thenewsapi", status: "failed", error: error instanceof Error ? error.message : "Unknown ingestion error" });
    }
  } else {
    console.warn("THENEWSAPI_API_TOKEN is not configured; skipped thenewsapi provider.");
    ingestion.push({ provider: "thenewsapi", status: "skipped", error: "THENEWSAPI_API_TOKEN is not configured" });
  }

  let enrichment: RefreshResult["enrichment"] = { status: "skipped", completed: 0, failed: 0 };
  if (process.env.GEMINI_API_KEY) {
    try {
      const result = await enrichPendingArticles(5);
      enrichment = { status: result.failed > 0 ? "failed" : "completed", completed: result.completed, failed: result.failed, pending: result.pending };
    } catch (error) {
      console.error("Auto-enrichment after refresh failed:", error);
      enrichment = { status: "failed", completed: 0, failed: 1, error: error instanceof Error ? error.message : "Unknown enrichment error" };
    }
  } else enrichment = { status: "skipped", completed: 0, failed: 0, error: "GEMINI_API_KEY is not configured" };

  let images: RefreshResult["images"] = { status: "completed", attempted: 0, updated: 0 };
  try {
    images = { status: "completed", ...(await backfillMissingImages(20)) };
  } catch (error) {
    console.error("Image backfill failed:", error);
    images = { status: "failed", attempted: 0, updated: 0, error: error instanceof Error ? error.message : "Unknown image backfill error" };
  }

  let attribution: RefreshResult["attribution"] = { status: "completed", attempted: 0, updated: 0 };
  try {
    attribution = { status: "completed", ...(await backfillMissingPublisherAttribution(100)) };
  } catch (error) {
    console.error("Publisher attribution backfill failed:", error);
    attribution = { status: "failed", attempted: 0, updated: 0, error: error instanceof Error ? error.message : "Unknown attribution error" };
  }

  const completedAt = new Date();
  const hasErrors = ingestion.some((run) => run.status === "failed") || enrichment.status === "failed" || images.status === "failed" || attribution.status === "failed";
  return { status: hasErrors ? "completed_with_errors" : "completed", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), ingestion, enrichment, images, attribution };
}

let refreshPromise: Promise<RefreshResult> | null = null;
let lastAttemptTime = 0;

export function refreshLiveNews() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = performRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/**
 * Checks if the last completed ingestion run is older than the threshold (default 3 hours).
 * If stale, triggers a background refresh asynchronously without blocking user traffic.
 */
export async function triggerAutoRefreshIfStale(staleThresholdHours = 3) {
  const now = Date.now();
  // Throttle database check so we don't query ingestion_runs on every rapid request
  if (now - lastAttemptTime < 5 * 60 * 1000) return;
  if (refreshPromise) return;

  lastAttemptTime = now;

  try {
    const [latestRun] = await db
      .select({ completedAt: ingestionRuns.completedAt })
      .from(ingestionRuns)
      .where(eq(ingestionRuns.status, "completed"))
      .orderBy(desc(ingestionRuns.completedAt))
      .limit(1);

    const thresholdMs = staleThresholdHours * 60 * 60 * 1000;
    const isStale = !latestRun?.completedAt || now - latestRun.completedAt.getTime() > thresholdMs;

    if (isStale) {
      console.log(`[Auto-Refresh] Ingestion is older than ${staleThresholdHours} hours. Refreshing in background...`);
      void refreshLiveNews()
        .catch((error) => {
          console.error("[Auto-Refresh Error]", error);
          return {
            status: "completed_with_errors",
            startedAt: new Date(now).toISOString(),
            completedAt: new Date().toISOString(),
            ingestion: [],
            enrichment: { status: "failed", completed: 0, failed: 1, error: error instanceof Error ? error.message : "Unknown refresh error" },
            images: { status: "failed", attempted: 0, updated: 0 },
            attribution: { status: "failed", attempted: 0, updated: 0 },
          } satisfies RefreshResult;
        });
    }
  } catch (error) {
    console.error("[Auto-Refresh Check Failed]", error);
  }
}
