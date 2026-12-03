import { ONE_YEAR_MS } from "../../shared/const.js";
import type { Express, Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getUserByOpenId, getUserByPhone, getDb, upsertUser } from "../db";
import { authProviderBindings, users } from "../../drizzle/schema";
import {
  clearYandexOAuthState,
  currentYandexOAuthState,
  getSessionCookieName,
  getSessionCookieOptions,
  setYandexOAuthState,
} from "./cookies";
import { sdk } from "./sdk";
import { ENV } from "./env";
import { mapYandexProfile, type YandexProfile } from "./yandex-profile";

async function resolveYandexAccount(yandexOpenId: string, yandexId: string, phone?: string | null) {
  const db = await getDb();
  if (!db) return undefined;
  const [binding] = await db.select().from(authProviderBindings).where(and(eq(authProviderBindings.channel, "yandex"), eq(authProviderBindings.providerUserId, yandexId))).limit(1);
  const phoneOwner = phone ? await getUserByPhone(phone) : undefined;
  if (phoneOwner?.phoneVerifiedAt && binding && binding.userId !== phoneOwner.id) {
    await db.update(authProviderBindings).set({ userId: phoneOwner.id, updatedAt: new Date() }).where(eq(authProviderBindings.id, binding.id));
    return phoneOwner;
  }
  if (binding) {
    const [user] = await db.select().from(users).where(eq(users.id, binding.userId)).limit(1);
    return user;
  }
  const current = await getUserByOpenId(yandexOpenId);
  const target = phoneOwner?.phoneVerifiedAt ? phoneOwner : current;
  if (!target) return undefined;
  await db.insert(authProviderBindings).values({ userId: target.id, channel: "yandex", providerUserId: yandexId, verifiedAt: new Date() }).onDuplicateKeyUpdate({ set: { userId: target.id, updatedAt: new Date() } });
  return target;
}

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

function allowedMobileReturnUri(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return /^manus\d+:$/.test(url.protocol) && url.pathname === "/oauth/callback" ? value : undefined;
  } catch {
    return undefined;
  }
}

function mobileReturnUriFromState(state: string | undefined) {
  if (!state?.startsWith("mobile|")) return undefined;
  return allowedMobileReturnUri(Buffer.from(state.slice("mobile|".length), "base64url").toString("utf8"));
}

async function syncUser(userInfo: {
  openId?: string | null;
  name?: string | null;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  gender?: string | null;
  birthDate?: string | null;
  phone?: string | null;
  phoneVerifiedAt?: Date | null;
  loginMethod?: string | null;
  platform?: string | null;
}) {
  if (!userInfo.openId) {
    throw new Error("openId missing from user info");
  }

  const lastSignedIn = new Date();
  await upsertUser({
    openId: userInfo.openId,
    name: userInfo.name || null,
    email: userInfo.email === undefined ? undefined : userInfo.email ?? null,
    firstName: userInfo.firstName ?? undefined,
    lastName: userInfo.lastName ?? undefined,
    gender: userInfo.gender ?? undefined,
    birthDate: userInfo.birthDate ?? undefined,
    phone: userInfo.phone ?? undefined,
    phoneVerifiedAt: userInfo.phoneVerifiedAt ?? undefined,
    loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
    lastSignedIn,
  });
  const saved = await getUserByOpenId(userInfo.openId);
  return (
    saved ?? {
      openId: userInfo.openId,
      name: userInfo.name,
      email: userInfo.email,
      loginMethod: userInfo.loginMethod ?? null,
      lastSignedIn,
    }
  );
}

function buildUserResponse(
  user:
    | Awaited<ReturnType<typeof getUserByOpenId>>
    | {
        openId: string;
        name?: string | null;
        email?: string | null;
        phone?: string | null;
        phoneVerifiedAt?: Date | null;
        loginMethod?: string | null;
        lastSignedIn?: Date | null;
      },
) {
  return {
    id: (user as any)?.id ?? null,
    openId: user?.openId ?? null,
    name: user?.name ?? null,
    email: user?.email ?? null,
    phone: (user as any)?.phone ?? null,
    phoneVerifiedAt: (user as any)?.phoneVerifiedAt ?? null,
    loginMethod: user?.loginMethod ?? null,
    lastSignedIn: (user?.lastSignedIn ?? new Date()).toISOString(),
  };
}

async function exchangeYandexCode(code: string) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: ENV.yandexClientId,
    client_secret: ENV.yandexClientSecret,
  });
  const response = await fetch("https://oauth.yandex.ru/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json() as { access_token?: string };
  if (!response.ok || !data.access_token) throw new Error("YANDEX_TOKEN_EXCHANGE_FAILED");
  return data.access_token;
}

async function getYandexProfile(accessToken: string): Promise<YandexProfile> {
  const response = await fetch("https://login.yandex.ru/info?format=json", {
    headers: { authorization: `OAuth ${accessToken}` },
  });
  const data = await response.json() as YandexProfile;
  if (!response.ok || data.id == null) throw new Error("YANDEX_PROFILE_FAILED");
  return data;
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/oauth/yandex/start", (req: Request, res: Response) => {
    if (!ENV.yandexClientId || !ENV.yandexClientSecret) {
      res.status(503).json({ error: "Yandex OAuth is not configured" });
      return;
    }
    const mobileReturnUri = allowedMobileReturnUri(getQueryParam(req, "return_uri"));
    const state = mobileReturnUri
      ? `mobile|${Buffer.from(mobileReturnUri, "utf8").toString("base64url")}`
      : randomBytes(32).toString("base64url");
    setYandexOAuthState(req, res, state);
    const authorizeUrl = new URL("https://oauth.yandex.ru/authorize");
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("client_id", ENV.yandexClientId);
    authorizeUrl.searchParams.set("redirect_uri", ENV.yandexRedirectUri);
    authorizeUrl.searchParams.set("state", state);
    res.redirect(302, authorizeUrl.toString());
  });

  app.get("/api/oauth/yandex/callback", async (req: Request, res: Response) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    const expectedState = currentYandexOAuthState(req);
    clearYandexOAuthState(req, res);
    if (!ENV.yandexClientId || !ENV.yandexClientSecret || !code || !state || !expectedState || state !== expectedState) {
      res.status(400).json({ error: "Invalid Yandex OAuth state or code" });
      return;
    }
    const mobileReturnUri = mobileReturnUriFromState(expectedState);
    try {
      const profile = await getYandexProfile(await exchangeYandexCode(code));
      const mapped = mapYandexProfile(profile);
      const yandexOpenId = `yandex:${String(profile.id)}`;
      const linked = await resolveYandexAccount(yandexOpenId, String(profile.id), mapped.phoneVerified ? mapped.phone : undefined);
      let user;
      if (linked) {
        // Keep the existing user row, including owner/admin role, memberships,
        // addresses and orders. Yandex is only an additional login identity.
        await upsertUser({ openId: linked.openId, lastSignedIn: new Date() });
        user = await getUserByOpenId(linked.openId);
      } else {
        let phone: string | undefined = mapped.phone ?? undefined;
        let phoneVerifiedAt: Date | undefined;
        const current = await getUserByOpenId(yandexOpenId);
        if (mapped.phoneVerified && phone) phoneVerifiedAt = current?.phoneVerifiedAt ?? new Date();
        user = await syncUser({
          openId: yandexOpenId,
          name: mapped.name,
          firstName: mapped.firstName,
          lastName: mapped.lastName,
          gender: mapped.gender,
          birthDate: mapped.birthDate,
          phone,
          phoneVerifiedAt,
          email: mapped.email ?? undefined,
          loginMethod: "yandex",
        });
      }
      if (!user) throw new Error("YANDEX_USER_NOT_FOUND");
      const sessionToken = await sdk.createSessionToken(user.openId, {
        name: user.name || profile.display_name || "",
        expiresInMs: ONE_YEAR_MS,
      });
      res.cookie(getSessionCookieName(req), sessionToken, {
        ...getSessionCookieOptions(req),
        maxAge: ONE_YEAR_MS,
      });
      if (mobileReturnUri) {
        const userPayload = Buffer.from(JSON.stringify(buildUserResponse(user)), "utf8").toString("base64url");
        const callbackUrl = new URL(mobileReturnUri);
        callbackUrl.searchParams.set("sessionToken", sessionToken);
        callbackUrl.searchParams.set("user", userPayload);
        res.redirect(302, callbackUrl.toString());
        return;
      }
      res.redirect(302, "/");
    } catch {
      console.error("[OAuth] Yandex callback failed");
      res.status(502).json({ error: "Yandex OAuth callback failed" });
    }
  });

  app.get("/api/oauth/callback", async (req: Request, res: Response) => {
    if (!ENV.usesManusOAuth) {
      res.status(503).json({ error: "Manus OAuth is disabled in standalone mode" });
      return;
    }
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      await syncUser(userInfo);
      const sessionToken = await sdk.createSessionToken(userInfo.openId!, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(getSessionCookieName(req), sessionToken, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS,
      });

      // Redirect to the paired Expo web origin. The session cookie remains host-only on
      // the API origin and is sent back by credentialed API requests.
      const frontendUrl =
        process.env.EXPO_WEB_PREVIEW_URL ||
        process.env.EXPO_PACKAGER_PROXY_URL ||
        "http://localhost:8081";
      res.redirect(302, frontendUrl);
    } catch {
      console.error("[OAuth] Callback failed");
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });

  app.get("/api/oauth/mobile", async (req: Request, res: Response) => {
    if (!ENV.usesManusOAuth) {
      res.status(503).json({ error: "Manus OAuth is disabled in standalone mode" });
      return;
    }
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");

    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }

    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      const user = await syncUser(userInfo);

      const sessionToken = await sdk.createSessionToken(userInfo.openId!, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(getSessionCookieName(req), sessionToken, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS,
      });

      res.json({
        app_session_id: sessionToken,
        user: buildUserResponse(user),
      });
    } catch {
      console.error("[OAuth] Mobile exchange failed");
      res.status(500).json({ error: "OAuth mobile exchange failed" });
    }
  });

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    const cookieOptions = getSessionCookieOptions(req);
    res.clearCookie(getSessionCookieName(req), {
      ...cookieOptions,
      maxAge: -1,
    });
    res.json({ success: true });
  });

  // Get current authenticated user - works with both cookie (web) and Bearer token (mobile)
  app.get("/api/auth/me", async (req: Request, res: Response) => {
    try {
      const user = await sdk.authenticateRequest(req);
      res.json({ user: buildUserResponse(user) });
    } catch {
      console.error("[Auth] /api/auth/me failed");
      res.status(401).json({ error: "Not authenticated", user: null });
    }
  });

  // Establish session cookie from Bearer token
  // Used by iframe preview: frontend receives token via postMessage, then calls this endpoint
  // to get a proper Set-Cookie response from the backend (3000-xxx domain)
  app.post("/api/auth/session", async (req: Request, res: Response) => {
    try {
      // Authenticate using Bearer token from Authorization header
      const user = await sdk.authenticateRequest(req);

      // Get the token from the Authorization header to set as cookie
      const authHeader = req.headers.authorization || req.headers.Authorization;
      if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
        res.status(400).json({ error: "Bearer token required" });
        return;
      }
      const token = authHeader.slice("Bearer ".length).trim();

      // Set cookie for this domain (3000-xxx)
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(getSessionCookieName(req), token, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS,
      });

      res.json({ success: true, user: buildUserResponse(user) });
    } catch {
      console.error("[Auth] /api/auth/session failed");
      res.status(401).json({ error: "Invalid token" });
    }
  });
}
