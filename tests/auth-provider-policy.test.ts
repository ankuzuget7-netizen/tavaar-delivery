import { describe, expect, it } from "vitest";
import { assertProviderCanComplete, assertProviderCanStart } from "../server/auth-provider-policy";

describe("MAX provider binding security", () => {
  const maxBinding = { userId: 8, channel: "max" as const, providerUserId: "max-200", providerChatId: "max-chat-200" };

  it("rejects login through an unbound MAX account", () => {
    expect(() => assertProviderCanStart({ purpose: "login", userId: maxBinding.userId, providerUserId: "attacker-provider", providerChatId: "attacker-chat" })).toThrow("PROVIDER_NOT_BOUND");
  });

  it("rejects a MAX account already bound to another account during registration", () => {
    expect(() => assertProviderCanStart({ purpose: "register", providerUserId: maxBinding.providerUserId, providerChatId: maxBinding.providerChatId!, binding: maxBinding })).toThrow("PROVIDER_ALREADY_BOUND");
  });

  it("rejects a MAX chat identity mismatch", () => {
    expect(() => assertProviderCanStart({ purpose: "login", userId: maxBinding.userId, providerUserId: maxBinding.providerUserId, providerChatId: "different-chat", binding: maxBinding })).toThrow("PROVIDER_ALREADY_BOUND");
  });

  it("allows a first MAX binding only after the authenticated change-phone flow", () => {
    expect(() => assertProviderCanComplete({ purpose: "change_phone", userId: 7 })).not.toThrow();
  });

  it("does not allow a binding owned by another user to complete login", () => {
    expect(() => assertProviderCanComplete({ purpose: "login", userId: 7, binding: { ...maxBinding, userId: 9 } })).toThrow("PROVIDER_NOT_BOUND");
  });

  it("allows the exact previously verified MAX binding to complete login", () => {
    expect(() => assertProviderCanComplete({ purpose: "login", userId: maxBinding.userId, binding: maxBinding })).not.toThrow();
  });
});
