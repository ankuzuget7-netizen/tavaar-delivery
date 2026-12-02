# Аудит подготовки «Таваар Доставка» к RuStore

Дата: 2 декабря 2026 года

## Итоговый статус

Технический AAB подготовлен и проверен, но приложение пока **не готово к честной отправке на модерацию**. Отправка в модерацию не выполнялась.

Основные блокеры:

1. В форме версии RuStore не заполнена обязательная декларация типов собираемых данных; попытка сохранить черновик показала ошибку «Either correct input errors or clear fields with errors».
2. `https://tavaar.online/legal/privacy/` отвечает HTTP 200, но содержимое совпадает с главной страницей и не является политикой конфиденциальности. Этот URL нельзя выдавать модератору как рабочую privacy policy.
3. В проекте не обнаружены реальные скриншоты Android-интерфейса для загрузки в карточку. RuStore требует минимум три скриншота для каждого типа устройства, для которого они загружаются.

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

В проекте есть иконка `assets/images/icon.png` (1024×1024 PNG, около 1.23 MB). Для RuStore потребуется подготовить отдельный каталоговый вариант строго 512×512 с непрозрачным фоном согласно официальному требованию. В текущем проекте нет набора из трёх и более реальных Android-скриншотов для карточки.

Подготовлены текстовые варианты названия, краткого и подробного описания, но категорию, возрастную маркировку, декларацию данных/разрешений и контакты разработчика необходимо проверить в форме RuStore.

## Официальные источники

- RuStore: [Upload AAB](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/app-publication/new-version-app/upload-aab)
- RuStore: [How to publish an app](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/app-publication)
- RuStore: [App Review Guidelines](https://www.rustore.ru/help/en/developers/publishing-and-verifying-apps/requirement-apps)
- Google: [Sign your app](https://developer.android.com/studio/publish/app-signing)

## Что нужно завершить

1. Заполнить декларацию разрешений и пользовательских данных по фактическому поведению приложения, контакты, категорию, возрастную маркировку и описание.
2. Разместить настоящую privacy policy по стабильному URL с фактическими реквизитами оператора либо корректно определить законную модель до коммерческого запуска.
3. Подготовить минимум три реальные скриншота Android-версии и каталоговую иконку 512×512 с непрозрачным фоном.
4. Повторно сохранить карточку как черновик и проверить все поля.
5. Перед финальной кнопкой отдельно подтвердить отправку на модерацию.

Никаких действий по отправке на модерацию или публикации в рамках этого аудита не выполнялось.
