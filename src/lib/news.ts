import { and, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { articleCategories, articleSummaries, articleTags, articles, categories, sources, tags } from "@/db/schema";
import { decodeHtmlEntities } from "./ingestion/utils";
import { isUsefulHeadline, pickCompleteSummary } from "./content-quality";

function readableArticleFilter() {
  return sql`(
    ${articles.title} NOT ILIKE '%best %'
    AND ${articles.title} NOT ILIKE '%top %'
    AND ${articles.title} NOT ILIKE '%deals%'
    AND ${articles.title} NOT ILIKE '%sale%'
    AND ${articles.title} NOT ILIKE '%buying guide%'
    AND ${articles.title} NOT ILIKE '%gift guide%'
    AND ${articles.title} NOT ILIKE '%podcast%'
    AND ${articles.title} NOT ILIKE '%review%'
    AND ${articles.title} NOT ILIKE '%sponsored%'
    AND ${articles.title} NOT ILIKE '%discount%'
  )`;
}

export type ArticleQuery = {
  page?: number;
  limit?: number;
  query?: string;
  category?: string;
  source?: string;
};

export async function getArticles(input: ArticleQuery = {}) {
  const page = Math.max(input.page ?? 1, 1);
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const candidateLimit = Math.min(Math.max(limit * 4, limit + 1), 100);
  const filters = [ne(articles.status, "hidden"), readableArticleFilter()];

  if (input.query) {
    filters.push(or(ilike(articles.title, `%${input.query}%`), ilike(articles.description, `%${input.query}%`))!);
  }
  if (input.source) filters.push(eq(sources.slug, input.source));
  if (input.category) {
    filters.push(inArray(articles.id, db.select({ articleId: articleCategories.articleId }).from(articleCategories).innerJoin(categories, eq(articleCategories.categoryId, categories.id)).where(eq(categories.slug, input.category))));
  }

  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      url: articles.canonicalUrl,
      sourceName: sources.name,
      sourceSlug: sources.slug,
      publisherName: articles.publisherName,
      publisherUrl: articles.publisherUrl,
      publishedAt: articles.publishedAt,
      imageUrl: articles.imageUrl,
      description: articles.description,
      contentExcerpt: articles.contentExcerpt,
      readTimeMinutes: articles.readTimeMinutes,
      summary: articleSummaries.summary,
      status: articles.status,
    })
    .from(articles)
    .innerJoin(sources, eq(articles.sourceId, sources.id))
    .leftJoin(articleSummaries, eq(articleSummaries.articleId, articles.id))
    .where(and(...filters))
    .orderBy(desc(articles.publishedAt))
    .limit(candidateLimit + 1)
    .offset((page - 1) * limit);

  const visibleRows = rows
    .filter((article) => isUsefulHeadline(article.title) && pickCompleteSummary(article.summary, article.description, article.contentExcerpt))
    .slice(0, limit);
  const categoryRows = visibleRows.length
    ? await db
        .select({ articleId: articleCategories.articleId, name: categories.name })
        .from(articleCategories)
        .innerJoin(categories, eq(articleCategories.categoryId, categories.id))
        .where(inArray(articleCategories.articleId, visibleRows.map((article) => article.id)))
    : [];
  const categoryMap = new Map<string, string[]>();
  for (const category of categoryRows) {
    const names = categoryMap.get(category.articleId) ?? [];
    names.push(category.name);
    categoryMap.set(category.articleId, names);
  }

  return {
    articles: visibleRows.map((article) => {
      const description = decodeHtmlEntities(article.description);
      const contentExcerpt = decodeHtmlEntities(article.contentExcerpt);
      return {
        id: article.id,
        title: decodeHtmlEntities(article.title) ?? article.title,
        slug: article.slug,
        url: article.url,
        sourceName: article.publisherName ?? article.sourceName,
        sourceSlug: article.sourceSlug,
        publishedAt: article.publishedAt,
        imageUrl: article.imageUrl,
        description,
        readTimeMinutes: article.readTimeMinutes,
        summary: pickCompleteSummary(decodeHtmlEntities(article.summary), description, contentExcerpt)!,
        status: article.status,
        categories: categoryMap.get(article.id) ?? [],
      };
    }),
    page,
    limit,
    hasMore: rows.length > candidateLimit || visibleRows.length > limit,
  };
}

export async function getLatestArticles(limit = 20) {
  return db
    .select({
      id: articles.id,
      title: articles.title,
      url: articles.canonicalUrl,
      sourceName: sources.name,
      sourceUrl: sources.baseUrl,
      publisherName: articles.publisherName,
      publisherUrl: articles.publisherUrl,
      publishedAt: articles.publishedAt,
      author: articles.author,
      imageUrl: articles.imageUrl,
      description: articles.description,
      summary: articleSummaries.summary,
      keyPoints: articleSummaries.keyPoints,
      whyItMatters: articleSummaries.whyItMatters,
      status: articles.status,
    })
    .from(articles)
    .innerJoin(sources, eq(articles.sourceId, sources.id))
    .leftJoin(articleSummaries, eq(articleSummaries.articleId, articles.id))
    .where(ne(articles.status, "hidden"))
    .orderBy(desc(articles.publishedAt))
    .limit(limit);
}

export async function getArticleBySlug(slug: string) {
  const [article] = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      url: articles.canonicalUrl,
      sourceName: sources.name,
      sourceUrl: sources.baseUrl,
      publisherName: articles.publisherName,
      publisherUrl: articles.publisherUrl,
      publishedAt: articles.publishedAt,
      author: articles.author,
      imageUrl: articles.imageUrl,
      description: articles.description,
      contentExcerpt: articles.contentExcerpt,
      readTimeMinutes: articles.readTimeMinutes,
      summary: articleSummaries.summary,
      keyPoints: articleSummaries.keyPoints,
      whyItMatters: articleSummaries.whyItMatters,
    })
    .from(articles)
    .innerJoin(sources, eq(articles.sourceId, sources.id))
    .leftJoin(articleSummaries, eq(articleSummaries.articleId, articles.id))
    .where(and(eq(articles.slug, slug), ne(articles.status, "hidden"), readableArticleFilter()))
    .limit(1);

  if (!article) return undefined;
  const summary = pickCompleteSummary(
    decodeHtmlEntities(article.summary),
    decodeHtmlEntities(article.description),
    decodeHtmlEntities(article.contentExcerpt),
  );
  if (!summary) return undefined;

  const [categoryRows, tagRows] = await Promise.all([
    db
      .select({ id: categories.id, name: categories.name, slug: categories.slug })
      .from(articleCategories)
      .innerJoin(categories, eq(articleCategories.categoryId, categories.id))
      .where(eq(articleCategories.articleId, article.id)),
    db
      .select({ name: tags.name, slug: tags.slug })
      .from(articleTags)
      .innerJoin(tags, eq(articleTags.tagId, tags.id))
      .where(eq(articleTags.articleId, article.id)),
  ]);

  const relatedCategoryIds = categoryRows.map((category) => category.id);
  const relatedIds = relatedCategoryIds.length
    ? await db
        .select({ articleId: articleCategories.articleId })
        .from(articleCategories)
        .where(and(inArray(articleCategories.categoryId, relatedCategoryIds), ne(articleCategories.articleId, article.id)))
    : [];
  const related = relatedIds.length
    ? await db
        .select({
          id: articles.id,
          slug: articles.slug,
          title: articles.title,
          sourceName: sources.name,
          publishedAt: articles.publishedAt,
          summary: articleSummaries.summary,
          description: articles.description,
          contentExcerpt: articles.contentExcerpt,
        })
        .from(articles)
        .innerJoin(sources, eq(articles.sourceId, sources.id))
        .leftJoin(articleSummaries, eq(articleSummaries.articleId, articles.id))
        .where(and(inArray(articles.id, relatedIds.map((row) => row.articleId)), ne(articles.status, "hidden"), readableArticleFilter()))
        .orderBy(desc(articles.publishedAt))
        .limit(4)
    : [];

  return {
    ...article,
    sourceName: article.publisherName ?? article.sourceName,
    sourceUrl: article.publisherUrl ?? article.sourceUrl,
    title: decodeHtmlEntities(article.title) ?? article.title,
    description: decodeHtmlEntities(article.description),
    contentExcerpt: decodeHtmlEntities(article.contentExcerpt),
    summary,
    keyPoints: article.keyPoints?.map((point) => decodeHtmlEntities(point) ?? point) ?? null,
    whyItMatters: decodeHtmlEntities(article.whyItMatters),
    categories: categoryRows,
    tags: tagRows,
    related: related
      .filter((item) => isUsefulHeadline(item.title) && pickCompleteSummary(item.summary, item.description, item.contentExcerpt))
      .map((item) => ({ ...item, title: decodeHtmlEntities(item.title) ?? item.title })),
  };
}

export async function getCategories() {
  const [categoryRows, articleRows] = await Promise.all([
    db
      .select({
        id: categories.id,
        name: categories.name,
        sortOrder: categories.sortOrder,
        slug: categories.slug,
      })
      .from(categories)
      .orderBy(categories.sortOrder),
    db
      .select({
        categoryId: articleCategories.categoryId,
        articleId: articles.id,
        title: articles.title,
        summary: articleSummaries.summary,
        description: articles.description,
        contentExcerpt: articles.contentExcerpt,
      })
      .from(articleCategories)
      .innerJoin(articles, eq(articleCategories.articleId, articles.id))
      .leftJoin(articleSummaries, eq(articleSummaries.articleId, articles.id))
      .where(and(ne(articles.status, "hidden"), readableArticleFilter())),
  ]);

  const articleCounts = new Map<string, number>();
  for (const article of articleRows) {
    if (!isUsefulHeadline(article.title) || !pickCompleteSummary(article.summary, article.description, article.contentExcerpt)) continue;
    articleCounts.set(article.categoryId, (articleCounts.get(article.categoryId) ?? 0) + 1);
  }

  return categoryRows.map((category) => ({
    ...category,
    articleCount: articleCounts.get(category.id) ?? 0,
  }));
}
