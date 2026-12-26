# LifeOS

LifeOS is a React Native app. Accounts and workspace records live on the device. Gemini features need internet access and a key. There is no local server, database service or Docker setup.

## Windows and Android

Use Node 22, JDK 17, Android Studio and an Android SDK configured through ANDROID_HOME. Run npm ci in this folder on a fresh checkout. The release script uses the offline Gradle cache. On a new machine, run android\gradlew.bat -p android :app:assembleDebug once with internet access to populate dependencies.

| Command | Purpose |
| --- | --- |
| npm start | Start Metro for development |
| npm run android | Run a debug build on a development device |
| npm run apk | Build a signed private APK with the Gemini key |
| npm run apk:install | Build and update one USB phone with the Gemini key |
| npm run apk -- -NoGemini | Build without embedding a key |
| npm test -- --runInBand | Run the Jest tests |
| npm run typecheck | Check TypeScript |

The release goes to android/app/build/outputs/apk/release/app-release.apk. The signing key and Windows-protected password are in android/.personal-signing. Preserve both for updates. The debug signature cannot replace a signed release. Use the release install command to preserve existing phone data.

## Gemini

Both APK commands embed GEMINI_API_KEY from the ignored root .env by default. An embedded key is recoverable from the APK. Keep that APK, .env and the signing files private. For sharing, build with -NoGemini and configure a key inside Me → Gemini AI.

## Code map

- index.js registers App.tsx and passes Android launch settings into the app.
- src/screens and src/components contain the interface.
- src/services/request.ts dispatches requests to src/personal/local.ts on the device.
- src/planning contains the scheduler, routine rules, validation and shared types.
- src/personal/ai.ts handles Gemini calls.
- __tests__ contains Jest tests.
