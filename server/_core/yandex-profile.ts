export type YandexProfile = {
  id?: string | number;
  first_name?: string | null;
  last_name?: string | null;
  real_name?: string | null;
  display_name?: string | null;
  default_email?: string | null;
  birthday?: string | null;
  sex?: string | null;
  phone_verified?: boolean;
  default_phone?: { number?: string | null; verified?: boolean } | null;
};

export function mapYandexProfile(profile: YandexProfile) {
  const phone = profile.default_phone?.number?.trim() || null;
  // Yandex's documented /info response exposes default_phone.number, but not
  // a verified flag. Never infer verification from the phone's presence.
  const phoneVerified = profile.phone_verified === true || profile.default_phone?.verified === true;
  return {
    name: profile.real_name?.trim() || profile.display_name?.trim() || "Пользователь Яндекса",
    firstName: profile.first_name?.trim() || null,
    lastName: profile.last_name?.trim() || null,
    gender: profile.sex?.trim() || null,
    birthDate: profile.birthday && /^\d{4}-\d{2}-\d{2}$/.test(profile.birthday) ? profile.birthday : null,
    email: profile.default_email?.trim() || null,
    phone,
    phoneVerified,
  };
}
