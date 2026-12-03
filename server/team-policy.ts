import { normalizeRussianPhone } from "../lib/phone";

export type RestaurantTeamRole = "owner" | "manager" | "staff";

/** Canonicalize the supported Russian account phone format without guessing country codes. */
export function normalizeTeamPhone(value: string) {
  const normalized = normalizeRussianPhone(value);
  if (normalized) return normalized;
  throw new Error("INVALID_PHONE");
}

/** One account has one restaurant-scoped team role at a restaurant. */
export function assertTeamRoleAvailable(existingRoles: readonly RestaurantTeamRole[], requested: Exclude<RestaurantTeamRole, "owner">) {
  if (existingRoles.length === 0) return;
  if (existingRoles.includes(requested)) throw new Error("TEAM_MEMBER_ALREADY_EXISTS");
  throw new Error("TEAM_ROLE_CONFLICT");
}
