# Yandex ID findings

- Official user-information documentation: https://yandex.ru/dev/id/doc/en/user-information
  - With Phone number access, documented JSON returns `default_phone: { id, number }`.
  - The documented `/info` JSON does not include a `verified` property for the phone.
  - With Login, first name, last name, and gender access, fields include `first_name`, `last_name`, `display_name`, `real_name`, and `sex`.
  - With Date of birth access, field `birthday` is returned as `YYYY-MM-DD`.
- Official app registration documentation: https://yandex.ru/dev/id/doc/en/register-auth.md
  - Authorization apps select data access in Yandex OAuth control panel, including login/name/gender, email, phone, and birthday.
  - Select only data the service uses; user sees requested data and can revoke access.
- Implementation consequence: the backend saves the phone when returned, but sets `users.phoneVerifiedAt` only when the server payload explicitly contains `phone_verified: true` or `default_phone.verified: true`. Presence of `default_phone.number` alone is never treated as proof of verification.
