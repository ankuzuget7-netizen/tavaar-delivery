import { and, asc, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { storySlides, stories, storyViews } from "../drizzle/schema";
import { getDb } from "./db";
import { storagePut } from "./storage";

const now = () => new Date();
const activeWhere = () => and(
  eq(stories.status, "published"),
  or(isNull(stories.startsAt), lte(stories.startsAt, now())),
  or(isNull(stories.endsAt), gt(stories.endsAt, now())),
);

function parseDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("INVALID_DATE");
  return date;
}

export async function listActiveStories() {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(stories).where(activeWhere()).orderBy(asc(stories.sortOrder), desc(stories.createdAt));
  if (!rows.length) return [];
  const slides = await db.select().from(storySlides).where(sql`${storySlides.storyId} IN (${sql.join(rows.map((row) => sql`${row.id}`), sql`, `)})`).orderBy(asc(storySlides.storyId), asc(storySlides.sortOrder));
  return rows.map((story) => {
    const first = slides.find((slide) => slide.storyId === story.id);
    return { id: story.id, title: story.title, description: story.description, ctaLabel: story.ctaLabel, ctaUrl: story.ctaUrl, startsAt: story.startsAt, endsAt: story.endsAt, slideCount: slides.filter((slide) => slide.storyId === story.id).length, coverUrl: first?.mediaUrl ?? null, coverKind: first?.mediaKind ?? "image" };
  });
}

export async function getPublicStory(storyId: number) {
  const db = await getDb();
  if (!db) throw new Error("STORY_NOT_FOUND");
  const [story] = await db.select().from(stories).where(and(eq(stories.id, storyId), activeWhere())).limit(1);
  if (!story) throw new Error("STORY_NOT_FOUND");
  const slides = await db.select().from(storySlides).where(eq(storySlides.storyId, storyId)).orderBy(asc(storySlides.sortOrder), asc(storySlides.id));
  return { ...story, slides: slides.map(({ storageKey: _storageKey, ...slide }) => slide) };
}

export async function recordStoryView(storyId: number, slideId: number | undefined, userId: number | undefined, viewerKey: string | undefined) {
  const db = await getDb();
  if (!db) return { recorded: false };
  const [story] = await db.select({ id: stories.id }).from(stories).where(and(eq(stories.id, storyId), activeWhere())).limit(1);
  if (!story) throw new Error("STORY_NOT_FOUND");
  await db.insert(storyViews).values({ storyId, slideId: slideId ?? null, userId: userId ?? null, viewerKey: viewerKey || null });
  return { recorded: true };
}

export async function listOwnerStories() {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(stories).orderBy(desc(stories.updatedAt), desc(stories.id));
  const result = [];
  for (const story of rows) {
    const slides = await db.select().from(storySlides).where(eq(storySlides.storyId, story.id)).orderBy(asc(storySlides.sortOrder), asc(storySlides.id));
    const [views] = await db.select({ count: sql<number>`count(*)` }).from(storyViews).where(eq(storyViews.storyId, story.id));
    result.push({ ...story, slides, views: Number(views?.count ?? 0) });
  }
  return result;
}

export async function createOwnerStory(actorUserId: number, input: { title: string; description?: string; ctaLabel?: string; ctaUrl?: string; startsAt?: string; endsAt?: string; sortOrder?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) throw new Error("INVALID_DATE_RANGE");
  const result = await db.insert(stories).values({ title: input.title, description: input.description || null, ctaLabel: input.ctaLabel || null, ctaUrl: input.ctaUrl || null, startsAt, endsAt, sortOrder: input.sortOrder ?? 0, createdByUserId: actorUserId });
  return { id: Number(result[0].insertId) };
}

export async function updateOwnerStory(input: { id: number; title: string; description?: string; ctaLabel?: string; ctaUrl?: string; startsAt?: string; endsAt?: string; sortOrder?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  if (startsAt && endsAt && endsAt <= startsAt) throw new Error("INVALID_DATE_RANGE");
  const result = await db.update(stories).set({ title: input.title, description: input.description || null, ctaLabel: input.ctaLabel || null, ctaUrl: input.ctaUrl || null, startsAt, endsAt, sortOrder: input.sortOrder ?? 0 }).where(eq(stories.id, input.id));
  if (!result[0].affectedRows) throw new Error("STORY_NOT_FOUND");
  return { updated: true };
}

export async function setOwnerStoryStatus(id: number, status: "draft" | "published" | "archived") {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const [story] = await db.select({ id: stories.id }).from(stories).where(eq(stories.id, id)).limit(1);
  if (!story) throw new Error("STORY_NOT_FOUND");
  if (status === "published") {
    const [slide] = await db.select({ id: storySlides.id }).from(storySlides).where(eq(storySlides.storyId, id)).limit(1);
    if (!slide) throw new Error("STORY_NEEDS_SLIDE");
  }
  await db.update(stories).set({ status }).where(eq(stories.id, id));
  return { updated: true, status };
}

export async function deleteOwnerStory(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const result = await db.delete(stories).where(eq(stories.id, id));
  if (!result[0].affectedRows) throw new Error("STORY_NOT_FOUND");
  return { deleted: true };
}

export async function uploadOwnerStorySlide(input: { storyId: number; data: string; contentType: "image/jpeg" | "image/png" | "image/webp" | "video/mp4"; mediaKind: "image" | "video"; caption?: string; durationMs?: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const [story] = await db.select({ id: stories.id }).from(stories).where(eq(stories.id, input.storyId)).limit(1);
  if (!story) throw new Error("STORY_NOT_FOUND");
  const match = input.data.match(/^data:[^;]+;base64,(.+)$/);
  if (!match) throw new Error("INVALID_MEDIA");
  const payload = Buffer.from(match[1], "base64");
  const maxBytes = input.mediaKind === "video" ? 18 * 1024 * 1024 : 6 * 1024 * 1024;
  if (!payload.length || payload.length > maxBytes) throw new Error("MEDIA_TOO_LARGE");
  const extension = input.mediaKind === "video" ? "mp4" : input.contentType.split("/")[1];
  const uploaded = await storagePut(`stories/${input.storyId}/slide.${extension}`, payload, input.contentType);
  const [last] = await db.select({ sortOrder: storySlides.sortOrder }).from(storySlides).where(eq(storySlides.storyId, input.storyId)).orderBy(desc(storySlides.sortOrder)).limit(1);
  const result = await db.insert(storySlides).values({ storyId: input.storyId, sortOrder: (last?.sortOrder ?? -1) + 1, mediaKind: input.mediaKind, contentType: input.contentType, storageKey: uploaded.key, mediaUrl: uploaded.url, caption: input.caption || null, durationMs: Math.max(1500, Math.min(input.durationMs ?? 5000, 30000)) });
  return { id: Number(result[0].insertId), url: uploaded.url };
}

export async function deleteOwnerStorySlide(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const result = await db.delete(storySlides).where(eq(storySlides.id, id));
  if (!result[0].affectedRows) throw new Error("SLIDE_NOT_FOUND");
  return { deleted: true };
}

export async function getOwnerStoryStats(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB_UNAVAILABLE");
  const [story] = await db.select({ id: stories.id, title: stories.title }).from(stories).where(eq(stories.id, id)).limit(1);
  if (!story) throw new Error("STORY_NOT_FOUND");
  const [total] = await db.select({ count: sql<number>`count(*)` }).from(storyViews).where(eq(storyViews.storyId, id));
  const bySlide = await db.select({ slideId: storyViews.slideId, count: sql<number>`count(*)` }).from(storyViews).where(eq(storyViews.storyId, id)).groupBy(storyViews.slideId);
  return { ...story, totalViews: Number(total?.count ?? 0), bySlide: bySlide.map((row) => ({ slideId: row.slideId, views: Number(row.count) })) };
}
