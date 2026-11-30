# Платёжная архитектура «Таваар Доставка»

## Текущий безопасный режим

По умолчанию онлайн-оплата выключена:

```env
ONLINE_PAYMENTS_ENABLED=false
PAYMENT_PROVIDER=disabled
```

В этом режиме checkout использует наличную оплату, payment intent не создаётся, webhook возвращает `404`, а отсутствие платёжных ключей не ломает оформление заказа.

## Env-контракт для будущего провайдера

```env
ONLINE_PAYMENTS_ENABLED=true
PAYMENT_PROVIDER=<конкретный-провайдер>
PAYMENT_SHOP_ID=<идентификатор-магазина-или-терминала>
PAYMENT_PUBLIC_KEY=<публичный-ключ-или-токен>
PAYMENT_SECRET_KEY=<секретный-ключ-провайдера>
PAYMENT_WEBHOOK_SECRET=<секрет-подписи-webhook>
PAYMENT_API_URL=<официальный-api-url-провайдера>
PAYMENT_CALLBACK_URL=https://tavaar.online/payment/callback
```

Секреты нельзя помещать в web-export, мобильное приложение, GitHub или ответы пользователю. На сервере webhook должен быть настроен на:

```text
POST https://tavaar.online/api/payments/webhook
```

с заголовком `X-Payment-Signature` согласно протоколу выбранного провайдера.

## Что уже защищено

- `orders.restaurantId` и `payments.restaurantId` обязательны и проверяются вместе с `orderId`.
- На один заказ допускается максимум одна payment-запись.
- В payment snapshot записываются серверные `amountKopecks` и `currency`; сумма из клиента или webhook не может изменить сумму заказа.
- `idempotencyKey` платежа и пара `(provider, providerEventId)` уникальны.
- Повторный webhook возвращается как успешный duplicate без повторного изменения статуса.
- Обновление статуса не откатывает уже подтверждённый платёж в более раннее состояние.
- Клиентские payment endpoints проверяют владельца заказа.
- Денежные поля заказа и платежа остаются целыми копейками, без плавающей арифметики.

## Важное ограничение включения

`PAYMENT_PROVIDER` намеренно не угадывается по env. API, формат подписи, возвраты и отмены у YooKassa, Т-Банка, Robokassa и других провайдеров различаются. Поэтому простая вставка неизвестных токенов в env не может безопасно «сразу» включить эквайринг без выбора конкретного провайдера и его адаптера. Сейчас зарегистрирован безопасный `disabled` adapter; после выбора провайдера в него добавляется один named adapter, а расчёт заказов, payment tables, ownership checks, idempotency и webhook lifecycle переписывать не нужно.
