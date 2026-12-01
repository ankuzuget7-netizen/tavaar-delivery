import { parse as parseCookieHeader } from "cookie";
import type { CookieOptions, Request, RequestHandler } from "express";
import {
  LEGACY_COOKIE_NAME,
  SESSION_COOKIE_SUFFIX,
} from "../../shared/const.js";

function isSecureRequest(req: Request) {
  if (req.protocol === "https") return true;

  const forwardedProto = req.headers["x-forwarded-proto"];
  if (!forwardedProto) return false;

  const protoList = Array.isArray(forwardedProto) ? forwardedProto : forwardedProto.split(",");

  return protoList.some((proto) => proto.trim().toLowerCase() === "https");
}

export function getSessionCookieOptions(
  req: Request,
): Pick<CookieOptions, "httpOnly" | "path" | "sameSite" | "secure"> {
  const secure = isSecureRequest(req);
  return {
    httpOnly: true,
    path: "/",
    sameSite: secure ? "none" : "lax",
    secure,
  };
}

function configuredApiHostname(): string | null {
  const packager = process.env.EXPO_PACKAGER_PROXY_URL;
  if (!packager) return null;
  try {
    const url = new URL(packager);
    const hostname = url.hostname.replace(/^8081-/, "3000-");
    return hostname === url.hostname ? null : hostname;
  } catch {
    return null;
  }
}

function legacyParentDomain(hostname: string): string | null {
  const normalized = hostname.toLowerCase();
  if (normalized !== configuredApiHostname()?.toLowerCase()) return null;
  if (!/^3000-[a-z0-9-]+(?:\.[a-z0-9-]+){2,}$/.test(normalized)) return null;
  return `.${normalized.split(".").slice(-2).join(".")}`;
}

export function getSessionCookieName(req: Request): string {
  return isSecureRequest(req)
    ? `__Host-manus_session_${SESSION_COOKIE_SUFFIX}`
    : `manus_local_session_${SESSION_COOKIE_SUFFIX}`;
}

export function getLegacySessionCookieOptions(
  req: Request,
): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
  const secure = isSecureRequest(req);
  return {
    domain: legacyParentDomain(req.hostname) ?? undefined,
    httpOnly: true,
    path: "/",
    sameSite: secure ? "none" : "lax",
    secure,
  };
}

export function clearLegacySessionCookie(): RequestHandler {
  return (req, res, next) => {
    res.clearCookie(LEGACY_COOKIE_NAME, getLegacySessionCookieOptions(req));
    next();
  };
}

export function currentSessionCookie(req: Request): string | undefined {
  if (!req.headers.cookie) return undefined;
  return parseCookieHeader(req.headers.cookie)[getSessionCookieName(req)];
}

export const PHONE_FLOW_COOKIE = "tavaar_phone_flow";

export function currentPhoneFlowCookie(req: Request): string | undefined {
  if (!req.headers.cookie) return undefined;
  return parseCookieHeader(req.headers.cookie)[PHONE_FLOW_COOKIE];
}

export function setPhoneFlowCookie(req: Request, res: import("express").Response, value: string) {
  res.cookie(PHONE_FLOW_COOKIE, value, { ...getSessionCookieOptions(req), maxAge: 10 * 60 * 1000 });
}

export function clearPhoneFlowCookie(req: Request, res: import("express").Response) {
  res.clearCookie(PHONE_FLOW_COOKIE, { ...getSessionCookieOptions(req), maxAge: -1 });
}

export const YANDEX_OAUTH_STATE_COOKIE = "tavaar_yandex_oauth_state";

export function currentYandexOAuthState(req: Request): string | undefined {
  if (!req.headers.cookie) return undefined;
  return parseCookieHeader(req.headers.cookie)[YANDEX_OAUTH_STATE_COOKIE];
}

export function setYandexOAuthState(req: Request, res: import("express").Response, value: string) {
  const secure = isSecureRequest(req);
  res.cookie(YANDEX_OAUTH_STATE_COOKIE, value, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure,
    maxAge: 10 * 60 * 1000,
  });
}

export function clearYandexOAuthState(req: Request, res: import("express").Response) {
  const secure = isSecureRequest(req);
  res.clearCookie(YANDEX_OAUTH_STATE_COOKIE, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure,
    maxAge: -1,
  });
}
