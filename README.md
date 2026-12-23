# Dost Connect

## 1. Supabase
1. SQL Editor: run all of `schema.sql` once. It stops without changing anything if a table such as `profiles` already exists.
2. Authentication > Sign In / Providers: keep Email enabled. For quick testing you can turn "Confirm email" off; turn it on before release.
3. Accounts created before running the script have no profile. Sign up with a new one.

## 2. Run (Node 20+)
    cp .env.example .env     # add project URL and anon/publishable key
    npm install
    npm run dev

## 3. Android APK (needs Android Studio and JDK 21)
    npm run build
    npx cap add android      # first time only
    npm run android
In Android Studio: Build > Build APK(s). For later changes, run `npm run android` again.

## Test
Use two accounts (two devices, or a normal and a private window): add, accept, chat, check online dot, unread badge and read status.
From a third account, confirm those messages cannot be read.

## Notes
- Profile photos are in a public bucket: anyone with the link can view them.
- No push notifications when the app is closed.
