# Аудит подготовки «Таваар Доставка» к RuStore

Дата: 2 декабря 2026 года

## Итоговый статус

Версия **отправлена на модерацию RuStore**. Фактический статус в консоли после отправки: **Waiting for moderation**.

Публикация после одобрения настроена в режиме **Manual**: приложение не будет опубликовано автоматически. Кнопка `Publish` после одобрения потребует отдельного ручного действия и в рамках этой задачи не нажималась.

Оставшийся известный риск: `https://tavaar.online/legal/privacy/` отвечает HTTP 200, но содержимое ранее проверено как главная страница, а не полноценная политика конфиденциальности. Это не отменяет факта отправки, но может стать замечанием при модерации и требует исправления до коммерческого запуска.

## Проверенный AAB

Файл: `Tavaar_Delivery-1.0.0-versionCode2.aab`

- SHA-256: `f87022c62d3e4eb53891f02e750730b6b3e191835051b39266687d6255b2e385`
- Размер: 56,359,119 байт
- ZIP-тест AAB: пройден
- Package ID: `ru.tavaar.delivery`
- Version name: `1.0.0`
- Version code: `2`
- Подпись: RSA 2048 / SHA256withRSA; сертификат AAB соответствует EAS keystore по владельцу и публичному ключу
- AAB не изменялся во время проверки

## Проверенная EAS-конфигурация

- Профиль `android-store` существует.
- `distribution`: `store`.
- `android.buildType`: `app-bundle`.
- `android.image`: `latest`.
- Expo-конфигурация разрешается с package ID `ru.tavaar.delivery`, version `1.0.0`, versionCode `2`.
- EAS project ID: `e44b5ede-f42b-4cdd-ac0f-3e697ee4ca54`.
- Android min SDK задан как 24.

## Проверенный signing key

EAS keystore получен штатным GraphQL-клиентом EAS во временную директорию с ограниченными правами доступа. Секреты в отчёт не включены.

- Alias: `tavaar-upload`.
- Entry type: `PrivateKeyEntry`.
- RSA 2048.
- SHA-1: `E5:49:A7:00:FF:9C:15:FB:5E:10:77:6D:66:DF:3E:9A:F2:74:63:B4`.
- SHA-256: `30:59:B5:58:E1:AE:01:79:D6:C1:86:44:8E:33:2B:16:61:09:C8:78:83:5A:85:3D:9C:71:30:4A:E6:33:73:08`.

Статус в RuStore Console: для карточки `2063798606` новый PEPK ZIP и PEM загружены; после нажатия `Send signing key` консоль показала зелёный статус **Signing key loaded**. Ошибки извлечения ключа не показано.

Статус AAB: файл `Tavaar_Delivery-1.0.0-versionCode2.aab` принят формой; переход к шагу Technical details выполнен. Локально проверенные package ID и versionCode — `ru.tavaar.delivery` и `2`.

## Материалы карточки

В проекте есть иконка `assets/images/icon.png` (1024×1024 PNG, около 1.23 MB). Переданная пользователем каталоговая иконка сохранена как `rustore-icon-512.png`: PNG 512×512, непрозрачный фон, SHA-256 `6ee8058ee4f3d199a770c0a37c9288bacba34ae34da0e98aabe3a89543966ed3`.

Оригиналы шести переданных экранов сохранены в `rustore-screenshots/originals/`. Для предварительной загрузки подготовлены копии `rustore-screenshots/clean/` размером 1170×2080 (9:16) с удалённой нижней панелью Safari. Это не меняет того, что источник — мобильная веб-версия, поэтому перед модерацией нужна проверка допустимости этих материалов для Android-карточки.

В форме RuStore заполнены название, краткое и подробное описание, сайт, категория **Food and drink**, возрастная маркировка **0+**, декларация данных/разрешений и материалы карточки. Заполненного адреса электронной почты в форме не было; сайт `https://tavaar.online` указан как контакт разработчика.

## Официальные источники

- RuStore: [Upload AAB](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/app-publication/new-version-app/upload-aab)
- RuStore: [How to publish an app](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/app-publication)
- RuStore: [App Review Guidelines](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/requirement-apps)
- Google: [Sign your app](https://developer.android.com/studio/publish/app-signing)

## Фактические результаты отправки

- Карточка RuStore: `2063798606`.
- Версия в списке Versions: `1.0.0(1)` от 02.12.2026.
- Статус: **Waiting for moderation**.
- Режим выпуска: **Manual**, аудитория 100% после отдельной публикации.
- Иконка, шесть телефонных скриншотов, AAB, signing key и декларация разрешений отмечены в форме как выполненные.
- Автоматическая публикация не включалась; публикация вручную не выполнялась.

## Что остаётся после отправки

1. Дождаться решения модерации RuStore и не считать приложение одобренным до изменения статуса в консоли.
2. Исправить privacy URL и юридические реквизиты до коммерческого запуска; не заявлять текущий URL полноценной privacy policy.
3. При замечаниях модерации обновить карточку или новую версию по фактическим требованиям RuStore.
