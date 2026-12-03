import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import https from "node:https";
import path from "node:path";

export type PhoneChannel = "max";

type BotIdentity = { id: string; username: string };

function tokenFor() {
  const token = process.env.MAX_BOT_TOKEN;
  if (!token) throw new Error("BOT_NOT_CONFIGURED");
  return token;
}

async function maxRequest<T>(urlPath: string, init: { method?: string; body?: string } = {}) {
  const token = tokenFor();
  const caPaths = [
    process.env.MAX_TLS_CA_PATH,
    path.resolve(process.cwd(), "resources/certs/russian_trusted_ca_bundle.pem"),
    "/etc/ssl/certs/ca-certificates.crt",
  ].filter((value): value is string => Boolean(value));
  const caPath = caPaths.find((candidate) => {
    try {
      readFileSync(candidate);
      return true;
    } catch {
      return false;
    }
  });
  if (!caPath) throw new Error("MAX_TLS_CA_MISSING");
  const ca = readFileSync(caPath);
  const payload = init.body;
  const data = await new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
    const request = https.request(`https://platform-api2.max.ru${urlPath}`, {
      method: init.method || "GET",
      ca,
      headers: { authorization: token, ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}) },
      timeout: 15000,
    }, (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => {
        try { resolve({ status: response.statusCode || 500, body: JSON.parse(text) as Record<string, unknown> }); }
        catch { resolve({ status: response.statusCode || 500, body: {} }); }
      });
    });
    request.on("timeout", () => request.destroy(new Error("MAX_TIMEOUT")));
    request.on("error", (error) => reject(error instanceof Error && error.message === "MAX_TIMEOUT" ? error : new Error("MAX_PROVIDER_UNAVAILABLE")));
    if (payload) request.write(payload);
    request.end();
  });
  if (data.status < 200 || data.status >= 300) {
    const providerCode = typeof data.body.code === "string" ? data.body.code : undefined;
    const providerMessage = typeof data.body.message === "string" ? data.body.message.slice(0, 300) : undefined;
    console.error("[MAX] API request failed", { method: init.method || "GET", path: urlPath, status: data.status, providerCode, providerMessage });
    throw new Error(data.status === 401 ? "BOT_AUTH_FAILED" : "BOT_PROVIDER_ERROR");
  }
  return data.body as T;
}

export async function getBotIdentity(_channel: PhoneChannel): Promise<BotIdentity> {
  const result = await maxRequest<{ user_id?: number; username?: string }>("/me");
  if (!result.user_id || !result.username) throw new Error("BOT_USERNAME_UNAVAILABLE");
  return { id: String(result.user_id), username: result.username };
}

export async function createBotDeepLink(_channel: PhoneChannel, state: string) {
  const identity = await getBotIdentity("max");
  return `https://max.ru/${identity.username}?start=${encodeURIComponent(state)}`;
}

export async function sendBotCode(_channel: PhoneChannel, chatId: string, code: string) {
  const text = `Код подтверждения «Таваар Доставка»: ${code}. Код действует 5 минут и используется один раз.`;
  try {
    await maxRequest(`/messages?user_id=${encodeURIComponent(chatId)}`, {
      method: "POST",
      body: JSON.stringify({ text }),
    });
  } catch (error) {
    console.error("[MAX] auth code delivery failed", { operation: "send_auth_code", errorCode: error instanceof Error ? error.message : "UNKNOWN" });
    throw error;
  }
}

export function hashBotState(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function extractMaxStart(update: any) {
  if ((update?.update_type === "bot_started" || update?.updateType === "bot_started") && typeof update?.payload === "string") {
    const userId = update?.user?.user_id ?? update?.user?.userId ?? update?.user?.id;
    const chatId = update?.chat_id ?? update?.chatId ?? userId;
    if (userId != null && chatId != null) return { state: update.payload, chatId: String(chatId), userId: String(userId) };
  }
  const message = update?.message || update?.message_created || update?.body;
  const text = typeof message?.body?.text === "string" ? message.body.text : typeof message?.text === "string" ? message.text : "";
  const match = text.match(/^\/start(?:\s+([A-Za-z0-9_-]{20,64}))?/);
  const senderId = message?.sender?.user_id ?? message?.sender?.userId ?? update?.user?.user_id ?? update?.user?.id;
  const chatId = message?.recipient?.chat_id ?? message?.recipient?.chatId ?? message?.chat_id ?? senderId;
  if (!match?.[1] || senderId == null || chatId == null) return null;
  return { state: match[1], chatId: String(chatId), userId: String(senderId) };
}

export function parseBotStart(_channel: PhoneChannel, update: unknown) {
  return extractMaxStart(update);
}
