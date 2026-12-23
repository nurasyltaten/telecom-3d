# NEXORA LIVE для телефона

Пульт эфира на React Native (Expo SDK 58).

## Android

Нужны Android SDK и JDK 17+.

```bash
npm ci
npx expo prebuild -p android
cd android && ./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk
```

Без своего ключа release подписывается отладочным: ставить на свой телефон можно, публиковать нельзя.

Kaspi Monitor включается в приложении: **Ещё → Kaspi Monitor**. После установки не из магазина Android 13+ может закрыть доступ к уведомлениям. Тогда откройте «О приложении» → меню → «Разрешить ограниченные настройки». Некоторые оболочки усыпляют фоновые службы: отключите для приложения экономию батареи.

## iOS

Нужны Mac с Xcode и аккаунт Apple Developer: `npx expo prebuild -p ios && npx expo run:ios --device`. Kaspi Monitor на iPhone невозможен.

## Проверка

`npm run typecheck`, сценарий `e2e/mobile.mjs` и тесты разбора уведомлений описаны в корневом README.
