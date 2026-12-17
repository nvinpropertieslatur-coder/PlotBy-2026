# PlotBy Management Dashboard V1

This is a single local-development dashboard. It uses one User ID/password login, holds credentials only on the backend, and fetches property rows through the existing Node server and Supabase public client. The browser bundle does not contain Supabase keys. Sessions use an HTTP-only, SameSite=Lax cookie, are stored in memory for eight hours, and are cleared when the server stops.

## Run locally

1. Set `PLOTBY_DASHBOARD_USER_ID` and `PLOTBY_DASHBOARD_PASSWORD` in the project root `.env`. Use local-only credentials; do not commit them.
2. Confirm the root `.env` has the existing `EXPO_PUBLIC_SUPABASE_URL` and either `EXPO_PUBLIC_SUPABASE_ANON_KEY` or `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. From the project root, run `npm run server`.
4. In another terminal, run `cd admin-dashboard` and `npm run dev`.
5. Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). The dashboard connects to the backend at `http://127.0.0.1:3001` by default.

The dashboard API accepts requests only from a local development browser, uses credentialed CORS for the local Vite origin, and is disabled when `NODE_ENV=production`. It is not suitable for deployment. A public deployment needs real server-side user authentication and role authorization first.

## Current data limits

The dashboard reads `public.properties` and `public.agricultural_properties` using `select('*')` and the existing RLS behavior. Verification status is read only from `agricultural_properties.verification_status`; `properties.status` remains a listing status. The current schema/policies do not provide management authorization, so verification updates are read-only. No migrations are included or applied.
