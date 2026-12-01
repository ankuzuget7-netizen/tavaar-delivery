export const LEGACY_CART_KEY = "akdovurak.cart.v1";
export const CART_KEY_PREFIX = "tavaar.cart.v2.";
export const GUEST_SESSION_KEY = "tavaar.guest.session.v1";

export function getCartStorageKey(scope: string) {
  return `${CART_KEY_PREFIX}${scope}`;
}

export function getUserCartScope(userId: number | string) {
  return `user:${userId}`;
}

export function getGuestCartScope(sessionId: string) {
  return `guest:${sessionId}`;
}

export function shouldDiscardGuestCartOnScopeChange(previousScope: string | null, nextScope: string) {
  return Boolean(previousScope?.startsWith("user:") && nextScope.startsWith("guest:") && previousScope !== nextScope);
}
