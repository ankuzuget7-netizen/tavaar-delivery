import { describe, expect, it } from "vitest";
import { formatRussianPhone, isValidRussianPhone, normalizeRussianPhone } from "../lib/phone";

describe("order contact phone", () => {
  it("accepts canonical and masked Russian numbers", () => {
    expect(normalizeRussianPhone("+7 900 123-45-67")).toBe("+79001234567");
    expect(isValidRussianPhone("+7 (900) 123-45-67")).toBe(true);
    expect(formatRussianPhone("89001234567")).toBe("+7 (900) 123-45-67");
  });

  it.each(["", "8900123456", "+7 999 123 45 6", "+799912345678", "abc"]) (
    "rejects missing or malformed number %s",
    (phone) => expect(isValidRussianPhone(phone)).toBe(false),
  );
});
