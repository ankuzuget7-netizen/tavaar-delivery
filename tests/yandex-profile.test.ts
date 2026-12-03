import { describe, expect, it } from "vitest";
import { mapYandexProfile } from "../server/_core/yandex-profile";

describe("Yandex profile mapping", () => {
  it("maps permitted profile fields and keeps a phone unverified without an explicit flag", () => {
    const result = mapYandexProfile({
      id: "42",
      first_name: "Иван",
      last_name: "Иванов",
      real_name: "Иван Иванов",
      sex: "male",
      birthday: "1987-03-12",
      default_email: "ivan@example.com",
      default_phone: { number: "+79000000000" },
    });
    expect(result).toMatchObject({ name: "Иван Иванов", firstName: "Иван", lastName: "Иванов", gender: "male", birthDate: "1987-03-12", phone: "+79000000000", phoneVerified: false });
  });

  it("accepts verified status only when Yandex explicitly returns true", () => {
    expect(mapYandexProfile({ default_phone: { number: "+79000000000", verified: true } }).phoneVerified).toBe(true);
    expect(mapYandexProfile({ default_phone: { number: "+79000000000", verified: false } }).phoneVerified).toBe(false);
    expect(mapYandexProfile({ phone_verified: true, default_phone: { number: "+79000000000" } }).phoneVerified).toBe(true);
  });

  it("uses the Yandex login when no display name is provided", () => {
    expect(mapYandexProfile({ login: "yandex_user" }).name).toBe("yandex_user");
  });

  it("ignores malformed or incomplete birthday values", () => {
    expect(mapYandexProfile({ birthday: "0000-12-23" }).birthDate).toBe("0000-12-23");
    expect(mapYandexProfile({ birthday: "not-a-date" }).birthDate).toBeNull();
  });
});
