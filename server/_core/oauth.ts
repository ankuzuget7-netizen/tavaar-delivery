import { ONE_YEAR_MS } from "../../shared/const.js";
import type { Express, Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { getUserByOpenId, upsertUser } from "../db";
import {
  clearYandexOAuthState,
  currentYandexOAuthState,
  getSessionCookieName,
  getSessionCookieOptions,
  setYandexOAuthState,
} from "./cookies";
import { sdk } from "./sdk";
import { ENV } from "./env";

function getQueryParam(req: Request, key: string): string | undefined {
  const value = req.query[key];
  return typeof value === "string" ? value : undefined;
}

async function syncUser(userInfo: {
  openId?: string | null;
  name?: string | null;
  email?: string | null;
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
    email: userInfo.email ?? null,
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
        loginMethod?: string | null;
        lastSignedIn?: Date | null;
      },
) {
  return {
    id: (user as any)?.id ?? null,
    openId: user?.openId ?? null,
    name: user?.name ?? null,
    email: user?.email ?? null,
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

async function getYandexProfile(accessToken: string) {
  const response = await fetch("https://login.yandex.ru/info?format=json", {
    headers: { authorization: `OAuth ${accessToken}` },
  });
  const data = await response.json() as { id?: string | number; real_name?: string; display_name?: string; default_email?: string };
  if (!response.ok || data.id == null) throw new Error("YANDEX_PROFILE_FAILED");
  return data;
}

export function registerOAuthRoutes(app: Express) {
  app.get("/api/oauth/yandex/start", (req: Request, res: Response) => {
    if (!ENV.yandexClientId || !ENV.yandexClientSecret) {
      res.status(503).json({ error: "Yandex OAuth is not configured" });
      return;
    }
    const state = randomBytes(32).toString("base64url");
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
    try {
      const profile = await getYandexProfile(await exchangeYandexCode(code));
      const openId = `yandex:${String(profile.id)}`;
      const user = await syncUser({
        openId,
        name: profile.display_name || profile.real_name || "Пользователь Яндекса",
        email: profile.default_email || null,
        loginMethod: "yandex",
      });
      const sessionToken = await sdk.createSessionToken(openId, {
        name: user.name || profile.display_name || "",
        expiresInMs: ONE_YEAR_MS,
      });
      res.cookie(getSessionCookieName(req), sessionToken, {
        ...getSessionCookieOptions(req),
        maxAge: ONE_YEAR_MS,
      });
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
