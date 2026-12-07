import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";

import { isCompleteSummary } from "@/lib/content-quality";

const enrichmentSchema = z.object({
  summary: z.string().min(100),
  keyPoints: z.array(z.string().min(1)).min(2).max(5),
  whyItMatters: z.string().min(1),
});

export type ArticleEnrichment = z.infer<typeof enrichmentSchema>;

export function validateEnrichment(value: unknown, sourceText = "") {
  const enrichment = enrichmentSchema.parse(value);
  if (!isCompleteSummary(enrichment.summary)) {
    throw new Error("Gemini returned an incomplete summary");
  }
  const normalizedPoints = enrichment.keyPoints.map((point) => point.trim().toLowerCase());
  if (new Set(normalizedPoints).size !== normalizedPoints.length) {
    throw new Error("Gemini returned duplicate key points");
  }
  if (sourceText && !hasSourceOverlap(enrichment.summary, sourceText)) {
    throw new Error("Gemini summary is not grounded in the source material");
  }
  return enrichment;
}

function hasSourceOverlap(summary: string, sourceText: string) {
  const stopWords = new Set(["about", "after", "because", "could", "from", "have", "into", "more", "that", "than", "their", "there", "these", "they", "this", "through", "using", "with", "would"]);
  const sourceTokens = new Set(sourceText.toLowerCase().match(/[a-z][a-z0-9-]{4,}/g)?.filter((token) => !stopWords.has(token)) ?? []);
  const summaryTokens = summary.toLowerCase().match(/[a-z][a-z0-9-]{4,}/g) ?? [];
  return summaryTokens.filter((token) => sourceTokens.has(token)).length >= 2;
}

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING, description: "A complete, factual summary in two or three sentences. Never use ellipses or truncation markers." },
    keyPoints: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Two to five factual bullet points." },
    whyItMatters: { type: Type.STRING, description: "A concise explanation of why this matters to technology readers." },
  },
  required: ["summary", "keyPoints", "whyItMatters"],
} as const;

const systemInstruction = [
  "You summarize technology news for computer science students and technology professionals.",
  "Use only the source material provided in the user prompt.",
  "Do not invent facts, dates, quotes, causes, outcomes, or details that are not present.",
  "If the source material is too limited to support a complete summary, reject the article rather than guessing.",
  "Never copy a trailing ellipsis, truncation marker, or unfinished sentence into the summary.",
  "Return only JSON matching the requested schema.",
].join(" ");

export async function enrichArticle(input: {
  title: string;
  sourceName: string;
  publishedAt: Date;
  description?: string | null;
  contentExcerpt?: string | null;
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const sourceText = [input.description, input.contentExcerpt].filter(Boolean).join("\n\n");
  const prompt = [
    `Title: ${input.title}`,
    `Source: ${input.sourceName}`,
    `Published: ${input.publishedAt.toISOString()}`,
    `Source text: ${sourceText || "No source excerpt was provided."}`,
  ].join("\n");

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema,
      temperature: 0.1,
    },
  });

  const text = response.text;
  if (!text) throw new Error("Gemini returned an empty response");
  return validateEnrichment(JSON.parse(text), `${input.title}\n${sourceText}`);
}
