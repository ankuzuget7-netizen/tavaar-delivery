export const RUSSIAN_PHONE_RE = /^\+7\d{10}$/;

export function normalizeRussianPhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^8\d{10}$/.test(compact)) return `+7${compact.slice(1)}`;
  if (/^7\d{10}$/.test(compact)) return `+${compact}`;
  if (/^9\d{9}$/.test(compact)) return `+7${compact}`;
  if (/^\+7\d{10}$/.test(compact)) return compact;
  return "";
}

export function isValidRussianPhone(value: string) {
  return RUSSIAN_PHONE_RE.test(normalizeRussianPhone(value));
}

export function formatRussianPhone(value: string) {
  const normalized = normalizeRussianPhone(value);
  if (!normalized) return value.replace(/[^\d+]/g, "").slice(0, 18);
  const digits = normalized.slice(2);
  return `+7 (${digits.slice(0, 3)}${digits.length >= 3 ? ")" : ""}${digits.length > 3 ? ` ${digits.slice(3, 6)}` : ""}${digits.length > 6 ? `-${digits.slice(6, 8)}` : ""}${digits.length > 8 ? `-${digits.slice(8, 10)}` : ""}`;
}
