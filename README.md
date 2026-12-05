# Online Student Grievance Logging and Response System

A responsive Next.js + TypeScript web application for student complaint reporting with Firebase Auth, Firestore, and Firebase Hosting.

## Project Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Configure `NEXT_PUBLIC_FIREBASE_VAPID_KEY` in `.env.local` using the public Web Push certificate from Firebase Console.

4. Configure `FIREBASE_SERVICE_ACCOUNT` as a secret in Vercel for the staff user-deletion API. Use the JSON key for a service account with Firebase Authentication, Firestore, and Storage permissions. Never commit or share this key.

5. Deploy Firestore rules and any Firebase Cloud Functions:
   ```bash
   firebase deploy --only firestore:rules
   ```

## Architecture

- `src/app/` — Next.js routes and pages
- `src/components/` — reusable UI components
- `src/lib/` — Firebase helpers, validation, and type definitions
- `functions/` — complaint tracking, attachment access, and push-notification callables
- `src/app/api/staff/users/[userId]/route.ts` — staff-only user deletion API hosted by Vercel
- `db/migrations/` — initial PostgreSQL schema for the planned Firebase migration
- `firebase.json` — Firebase Hosting, Firestore rules, and Cloud Functions
- `firestore.rules` — Firestore security rules

Cloud Functions deployment requires the Firebase Blaze plan. The user-deletion API runs on Vercel and uses the server-only `FIREBASE_SERVICE_ACCOUNT` environment variable. Phone push notifications also require HTTPS and user permission; on iOS, the site must be added to the Home Screen.

The PostgreSQL schema is a migration starting point only. The live application still uses Firebase; do not switch traffic or remove Firebase data until the Clerk, Neon, Blob, and Web Push migrations have been completed and verified.

To prepare Neon, create a database, set its pooled connection string as `DATABASE_URL` in `.env.local` and in Vercel, then run `npm run db:migrate`. Applied migration filenames are recorded in `schema_migrations`, so rerunning the command safely skips completed files. This only creates the replacement schema; it does not copy Firebase data or change the live app.

## Next Steps

1. Configure Firebase project and Auth providers.
2. Implement role-based access control for students and admins.
3. Add complaint submission, moderation, notifications, and analytics.
4. Enable image/document uploads with Firebase Storage.

## Cost-safety and Local Development (Recommended)

To avoid unintended billing and to develop safely:

- Use the Firebase Spark plan for local development. Cloud Functions deployment requires Blaze; do not deploy backend functions unless billing is enabled for the Firebase project.
- Avoid Phone/SMS auth (it requires billing). Use Email/Password or OAuth providers.
- Use the Firebase Local Emulator Suite for Auth, Firestore, and Storage to develop and test locally.

Quick commands:

```bash
# install firebase-tools globally if you haven't
npm install -g firebase-tools

# start local emulators (Auth, Firestore, Storage, Hosting if configured)
npm run emulate

# export emulator data (useful before stopping)
npm run emulate:export

# re-start using exported data
npm run emulate:import
```

Monitor your project usage in the Firebase console and set budgets/alerts if you enable billing later.
