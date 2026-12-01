import { describe, expect, it } from "vitest";
import {
  CART_KEY_PREFIX,
  LEGACY_CART_KEY,
  getCartStorageKey,
  getGuestCartScope,
  getUserCartScope,
  shouldDiscardGuestCartOnScopeChange,
} from "../lib/cart-scope";

describe("cart storage isolation", () => {
  it("uses distinct keys for two guest sessions", () => {
    const first = getCartStorageKey(getGuestCartScope("session-a"));
    const second = getCartStorageKey(getGuestCartScope("session-b"));
    expect(first).not.toBe(second);
    expect(first).toBe(`${CART_KEY_PREFIX}guest:session-a`);
  });

  it("uses distinct keys for two authenticated users", () => {
    expect(getCartStorageKey(getUserCartScope(101))).not.toBe(getCartStorageKey(getUserCartScope(202)));
  });

  it("never uses the legacy global cart key", () => {
    expect(LEGACY_CART_KEY).toBe("akdovurak.cart.v1");
    expect(getCartStorageKey(getUserCartScope(1))).not.toBe(LEGACY_CART_KEY);
    expect(getCartStorageKey(getGuestCartScope("x"))).not.toBe(LEGACY_CART_KEY);
  });

  it("discards guest storage when leaving an authenticated scope", () => {
    expect(shouldDiscardGuestCartOnScopeChange("user:101", "guest:session-a")).toBe(true);
    expect(shouldDiscardGuestCartOnScopeChange("guest:session-a", "user:101")).toBe(false);
    expect(shouldDiscardGuestCartOnScopeChange("user:101", "user:202")).toBe(false);
    expect(shouldDiscardGuestCartOnScopeChange(null, "guest:session-a")).toBe(false);
  });
});
