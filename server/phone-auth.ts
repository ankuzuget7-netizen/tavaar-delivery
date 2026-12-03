import { createHash, randomInt, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { authProviderBindings, authSecurityEvents, phoneAuthChallenges, users } from "../drizzle/schema";
import { getDb } from "./db";
import { createBotDeepLink, hashBotState, type PhoneChannel, sendBotCode } from "./_core/bots";
import { assertProviderCanComplete, assertProviderCanStart } from "./auth-provider-policy";

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_INTERVAL_MS = 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_CHALLENGES_PER_WINDOW = 5;
const MAX_CODE_ATTEMPTS = 5;
const PHONE_RE = /^\+7\d{10}$/;

export type PhonePurpose = "register" | "login" | "change_phone" | "bind_provider";

export function normalizePhone(value: string) {
  const compact = value.replace(/[\s()-]/g, "");
  if (!PHONE_RE.test(compact)) throw new Error("INVALID_PHONE");
  return compact;
}

function hashValue(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function hashAuthContext(value: string) {
  return hashValue(value);
}

function maskPhone(phone: string) {
  return `${phone.slice(0, 3)}******${phone.slice(-2)}`;
}

async function recordSecurityEvent(db: Awaited<ReturnType<typeof getDb>>, input: { action: string; actorUserId?: number | null; phone?: string; ipHash?: string | null; sessionHash?: string | null; success?: boolean; metadata?: Record<string, unknown> }) {
  if (!db) return;
  try {
    await db.insert(authSecurityEvents).values({
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      phoneHash: input.phone ? hashValue(input.phone) : null,
      phoneMasked: input.phone ? maskPhone(input.phone) : null,
      ipHash: input.ipHash ?? null,
      sessionHash: input.sessionHash ?? null,
      success: input.success ? 1 : 0,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    });
  } catch (error) {
    console.error("[PhoneAuth] security audit write failed", { errorCode: error instanceof Error ? error.message : "UNKNOWN" });
  }
}

function makeCode() {
  return String(randomInt(1000, 10000));
}

function safeEqualHex(value: string, expected: string) {
  const actualBuffer = Buffer.from(hashValue(value), "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

async function findProviderBinding(db: Awaited<ReturnType<typeof getDb>>, channel: PhoneChannel, providerUserId: string) {
  if (!db) return undefined;
  const [binding] = await db.select().from(authProviderBindings).where(and(eq(authProviderBindings.channel, channel), eq(authProviderBindings.providerUserId, providerUserId))).limit(1);
  return binding ? { ...binding, channel: "max" as const } : undefined;
}

function publicChallenge(row: typeof phoneAuthChallenges.$inferSelect, deepLink?: string, flowToken?: string) {
  return {
    challengeId: row.id,
    channel: row.channel,
    deepLink,
    expiresAt: row.expiresAt,
    linked: Boolean(row.providerChatId),
    codeExpiresAt: row.codeExpiresAt,
    resendAvailableAt: row.resendAvailableAt,
    flowToken,
  };
}

export async function requestPhoneChallenge(input: { phone: string; channel: PhoneChannel; purpose: PhonePurpose; userId?: number; name?: string; acceptTerms?: boolean; acceptPrivacy?: boolean; flowToken?: string; ipHash?: string | null }) {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const phone = normalizePhone(input.phone);
  const flowToken = input.flowToken && /^[A-Za-z0-9_-]{32,128}$/.test(input.flowToken) ? input.flowToken : randomBytes(32).toString("base64url");
  const flowTokenHash = hashValue(flowToken);
  const ipHash = input.ipHash || null;
  const windowStart = new Date(Date.now() - RATE_WINDOW_MS);
  if (["change_phone", "bind_provider"].includes(input.purpose) && !input.userId) throw new Error("AUTH_REQUIRED");
  if (input.purpose === "register" && (!input.name?.trim() || !input.acceptTerms || !input.acceptPrivacy)) throw new Error("CONSENTS_REQUIRED");
  const [existing] = await db.select({ id: users.id, phoneVerifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.phone, phone)).limit(1);
  if (input.purpose === "register" && existing) throw new Error("PHONE_ALREADY_REGISTERED");
  if (input.purpose === "change_phone" && existing) throw new Error("PHONE_ALREADY_REGISTERED");
  if (input.purpose === "bind_provider" && (!existing || existing.id !== input.userId || !existing.phoneVerifiedAt)) throw new Error("PHONE_NOT_VERIFIED");
  if (input.purpose === "login" && (!existing || !existing.phoneVerifiedAt)) throw new Error("PHONE_NOT_REGISTERED");
  const [recent] = await db.select({ id: phoneAuthChallenges.id }).from(phoneAuthChallenges).where(and(eq(phoneAuthChallenges.phone, phone), eq(phoneAuthChallenges.channel, input.channel), eq(phoneAuthChallenges.purpose, input.purpose), isNull(phoneAuthChallenges.consumedAt), gt(phoneAuthChallenges.createdAt, new Date(Date.now() - RESEND_INTERVAL_MS)))).limit(1);
  if (recent) throw new Error("CHALLENGE_TOO_SOON");
  const [phoneCount] = await db.select({ count: sql<number>`count(*)` }).from(phoneAuthChallenges).where(and(eq(phoneAuthChallenges.phone, phone), gt(phoneAuthChallenges.createdAt, windowStart)));
  const [ipCount] = ipHash ? await db.select({ count: sql<number>`count(*)` }).from(phoneAuthChallenges).where(and(eq(phoneAuthChallenges.requestIpHash, ipHash), gt(phoneAuthChallenges.createdAt, windowStart))) : [{ count: 0 }];
  const [sessionCount] = await db.select({ count: sql<number>`count(*)` }).from(phoneAuthChallenges).where(and(eq(phoneAuthChallenges.requestSessionHash, flowTokenHash), gt(phoneAuthChallenges.createdAt, windowStart)));
  if (Number(phoneCount?.count) >= MAX_CHALLENGES_PER_WINDOW || Number(ipCount?.count) >= MAX_CHALLENGES_PER_WINDOW || Number(sessionCount?.count) >= MAX_CHALLENGES_PER_WINDOW) {
    await recordSecurityEvent(db, { action: "phone.challenge.rate_limited", actorUserId: existing?.id ?? input.userId, phone, ipHash, sessionHash: flowTokenHash, metadata: { channel: input.channel, purpose: input.purpose } });
    throw new Error("CHALLENGE_RATE_LIMITED");
  }
  const now = new Date();
  const state = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
  await db.update(phoneAuthChallenges).set({ consumedAt: now, codeHash: null, codeExpiresAt: null, resendAvailableAt: null }).where(and(eq(phoneAuthChallenges.phone, phone), eq(phoneAuthChallenges.channel, input.channel), eq(phoneAuthChallenges.purpose, input.purpose), isNull(phoneAuthChallenges.consumedAt)));
  const inserted = await db.insert(phoneAuthChallenges).values({
    userId: input.purpose === "register" ? null : existing?.id || input.userId || null,
    phone,
    channel: input.channel,
    purpose: input.purpose,
    stateHash: hashBotState(state),
    flowTokenHash,
    requestIpHash: ipHash,
    requestSessionHash: flowTokenHash,
    name: input.name?.trim() || null,
    termsAcceptedAt: input.acceptTerms ? now : null,
    privacyAcceptedAt: input.acceptPrivacy ? now : null,
    expiresAt,
  });
  const challengeId = Number(inserted[0].insertId);
  try {
    const deepLink = await createBotDeepLink(input.channel, state);
    const [row] = await db.select().from(phoneAuthChallenges).where(eq(phoneAuthChallenges.id, challengeId)).limit(1);
    if (!row) throw new Error("CHALLENGE_NOT_FOUND");
    await recordSecurityEvent(db, { action: "phone.challenge.requested", actorUserId: existing?.id ?? input.userId, phone, ipHash, sessionHash: flowTokenHash, success: true, metadata: { channel: input.channel, purpose: input.purpose } });
    return publicChallenge(row, deepLink, flowToken);
  } catch (error) {
    await db.delete(phoneAuthChallenges).where(eq(phoneAuthChallenges.id, challengeId));
    throw error;
  }
}

export async function getPhoneChallengeStatus(challengeId: number, flowToken?: string) {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const [row] = await db.select().from(phoneAuthChallenges).where(eq(phoneAuthChallenges.id, challengeId)).limit(1);
  if (!row || row.expiresAt <= new Date() || row.consumedAt) throw new Error("CHALLENGE_EXPIRED");
  if (!flowToken || !row.flowTokenHash || hashValue(flowToken) !== row.flowTokenHash) throw new Error("CHALLENGE_NOT_ALLOWED");
  return publicChallenge(row);
}

export async function handleBotStart(channel: PhoneChannel, state: string, providerUserId: string, providerChatId: string) {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const [row] = await db.select().from(phoneAuthChallenges).where(and(eq(phoneAuthChallenges.channel, channel), eq(phoneAuthChallenges.stateHash, hashBotState(state)), isNull(phoneAuthChallenges.consumedAt), gt(phoneAuthChallenges.expiresAt, new Date()))).limit(1);
  if (!row) throw new Error("CHALLENGE_EXPIRED");
  const binding = await findProviderBinding(db, channel, providerUserId);
  assertProviderCanStart({ purpose: row.purpose, userId: row.userId || undefined, providerUserId, providerChatId, binding });
  if (row.providerChatId && row.providerChatId !== providerChatId) throw new Error("CHALLENGE_ALREADY_LINKED");
  const now = new Date();
  if (row.codeHash && row.resendAvailableAt && row.resendAvailableAt > now) {
    return { challengeId: row.id, channel, chatId: channel === "max" ? row.providerUserId || providerChatId : providerChatId, code: null as string | null, alreadySent: true };
  }
  const code = makeCode();
  const codeExpiresAt = new Date(Date.now() + CODE_TTL_MS);
  const resendAvailableAt = new Date(Date.now() + RESEND_INTERVAL_MS);
  await db.update(phoneAuthChallenges).set({ providerUserId, providerChatId, linkedAt: now, codeHash: hashValue(code), codeExpiresAt, resendAvailableAt, attempts: 0 }).where(eq(phoneAuthChallenges.id, row.id));
  return { challengeId: row.id, channel, chatId: channel === "max" ? providerUserId : providerChatId, code, alreadySent: false };
}

export async function deliverBotCode(result: { challengeId: number; channel: PhoneChannel; chatId: string; code: string | null; alreadySent: boolean }) {
  if (!result.code || result.alreadySent) return result;
  try {
    await sendBotCode(result.channel, result.chatId, result.code);
  } catch (error) {
    console.error("[PhoneAuth] bot code delivery failed", { challengeId: result.challengeId, channel: result.channel, errorCode: error instanceof Error ? error.message : "UNKNOWN" });
    const db = await getDb();
    if (db) await db.update(phoneAuthChallenges).set({ codeHash: null, codeExpiresAt: null, resendAvailableAt: null }).where(eq(phoneAuthChallenges.id, result.challengeId));
    throw new Error("BOT_DELIVERY_FAILED");
  }
  return result;
}

export async function verifyPhoneChallenge(challengeId: number, code: string, options?: { purpose?: PhonePurpose; userId?: number; flowToken?: string; ipHash?: string | null }) {
  if (!/^\d{4}$/.test(code)) throw new Error("INVALID_CODE");
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  const [row] = await db.select().from(phoneAuthChallenges).where(eq(phoneAuthChallenges.id, challengeId)).limit(1);
  if (!row || row.expiresAt <= new Date() || row.consumedAt || !row.providerChatId || !row.providerUserId || !row.codeHash || !row.codeExpiresAt || row.codeExpiresAt <= new Date()) throw new Error("CODE_EXPIRED");
  if (row.channel !== "max") throw new Error("CHALLENGE_NOT_ALLOWED");
  if (!options?.flowToken || !row.flowTokenHash || hashValue(options.flowToken) !== row.flowTokenHash) {
    await recordSecurityEvent(db, { action: "phone.verify.flow_mismatch", actorUserId: row.userId, phone: row.phone, ipHash: options?.ipHash, sessionHash: row.flowTokenHash, metadata: { challengeId } });
    throw new Error("CHALLENGE_NOT_ALLOWED");
  }
  if (row.attempts >= MAX_CODE_ATTEMPTS) throw new Error("CODE_RATE_LIMITED");
  if (!safeEqualHex(code, row.codeHash)) {
    await db.update(phoneAuthChallenges).set({ attempts: sql`${phoneAuthChallenges.attempts} + 1` }).where(and(eq(phoneAuthChallenges.id, row.id), eq(phoneAuthChallenges.attempts, row.attempts), isNull(phoneAuthChallenges.consumedAt)));
    await recordSecurityEvent(db, { action: row.attempts + 1 >= MAX_CODE_ATTEMPTS ? "phone.verify.locked" : "phone.verify.invalid_code", actorUserId: row.userId, phone: row.phone, ipHash: options?.ipHash, sessionHash: row.flowTokenHash, metadata: { challengeId, attempt: row.attempts + 1 } });
    throw new Error(row.attempts + 1 >= MAX_CODE_ATTEMPTS ? "CODE_RATE_LIMITED" : "INVALID_CODE");
  }
  if (options?.purpose && row.purpose !== options.purpose) throw new Error("CHALLENGE_NOT_ALLOWED");
  if (options?.userId && row.userId !== options.userId) throw new Error("CHALLENGE_NOT_ALLOWED");
  const binding = await findProviderBinding(db, "max", row.providerUserId);
  assertProviderCanComplete({ purpose: row.purpose, userId: row.userId || undefined, binding });
  const [existing] = await db.select().from(users).where(eq(users.phone, row.phone)).limit(1);
  let user = existing;
  await db.transaction(async (tx) => {
    const now = new Date();
    await tx.update(phoneAuthChallenges).set({ consumedAt: now, verifiedAt: now }).where(and(eq(phoneAuthChallenges.id, row.id), isNull(phoneAuthChallenges.consumedAt)));
    if (row.purpose === "register") {
      if (existing) throw new Error("PHONE_ALREADY_REGISTERED");
      const inserted = await tx.insert(users).values({ openId: `phone_${randomBytes(18).toString("hex")}`, name: row.name, phone: row.phone, phoneVerifiedAt: now, authVersion: 1, termsAcceptedAt: row.termsAcceptedAt, privacyAcceptedAt: row.privacyAcceptedAt, loginMethod: row.channel });
      const userId = Number(inserted[0].insertId);
      await tx.insert(authProviderBindings).values({ userId, channel: row.channel, providerUserId: row.providerUserId!, providerChatId: row.providerChatId, verifiedAt: now });
      const [created] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
      user = created;
    } else if (row.purpose === "change_phone") {
      if (!row.userId || !options?.userId || row.userId !== options.userId) throw new Error("CHALLENGE_NOT_ALLOWED");
      const [owner] = await tx.select().from(users).where(eq(users.id, row.userId)).limit(1);
      if (!owner || !owner.phoneVerifiedAt) throw new Error("PHONE_NOT_VERIFIED");
      if (existing) throw new Error("PHONE_ALREADY_REGISTERED");
      await tx.update(users).set({ phone: row.phone, phoneVerifiedAt: now, loginMethod: row.channel, authVersion: sql`${users.authVersion} + 1` }).where(eq(users.id, row.userId));
      if (!binding) await tx.insert(authProviderBindings).values({ userId: row.userId, channel: row.channel, providerUserId: row.providerUserId!, providerChatId: row.providerChatId, verifiedAt: now });
      const [updated] = await tx.select().from(users).where(eq(users.id, row.userId)).limit(1);
      user = updated;
    } else if (row.purpose === "bind_provider") {
      if (!row.userId || !options?.userId || row.userId !== options.userId || !existing || existing.id !== row.userId || !existing.phoneVerifiedAt) throw new Error("CHALLENGE_NOT_ALLOWED");
      if (!binding) await tx.insert(authProviderBindings).values({ userId: row.userId, channel: row.channel, providerUserId: row.providerUserId!, providerChatId: row.providerChatId, verifiedAt: now });
      await tx.update(users).set({ loginMethod: row.channel, lastSignedIn: now }).where(eq(users.id, row.userId));
      const [updated] = await tx.select().from(users).where(eq(users.id, row.userId)).limit(1);
      user = updated;
    } else {
      if (!existing || !existing.phoneVerifiedAt) throw new Error("PHONE_NOT_VERIFIED");
      await tx.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastSignedIn: now }).where(eq(users.id, existing.id));
      user = { ...existing, failedLoginCount: 0, lockedUntil: null, lastSignedIn: now };
    }
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  await recordSecurityEvent(db, { action: "phone.verify.success", actorUserId: user.id, phone: row.phone, ipHash: options?.ipHash, sessionHash: row.flowTokenHash, success: true, metadata: { challengeId, purpose: row.purpose } });
  return user;
}
