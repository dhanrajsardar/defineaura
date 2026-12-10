# DEFINE AURA

Build the Life You Want — Through Challenges, Pressure & Limits.

## Project Structure
- `index.html` — Complete Define Aura frontend (Landing, Paywall, Onboarding, Today, Club, Journey, Aura Card)
- `assets/` — Transparent Define Aura logo, Never Give Up star, and cobalt horizon background
- `config.js` — Drop in your live payment checkout URLs (`$4.99/mo` & `$49` Lifetime) and Supabase keys
- `supabase-schema.sql` — Ready-to-run PostgreSQL schema & RLS policies for Supabase
- `api/webhook.js` — Vercel payment webhook endpoint

## Configuration
Copy the four public values from `.env.example` into `config.js`; the static page reads that file directly and does not load `.env` files. Set the server-only values from `.env.example` in Vercel. Never expose `SUPABASE_SERVICE_ROLE_KEY` or `DODO_PAYMENTS_WEBHOOK_KEY` in `config.js`.

Create a recurring `$4.99/month` product and a `$49` one-time product in Dodo Payments. Put their hosted payment URLs in `MONTHLY_CHECKOUT_URL` and `LIFETIME_CHECKOUT_URL` in `config.js`. Set their product IDs as `DODO_MONTHLY_PRODUCT_ID` and `DODO_LIFETIME_PRODUCT_ID` in Vercel.

Apply `supabase-schema.sql`, then add `https://<your-vercel-domain>/api/webhook` under **Developer → Webhooks** in Dodo Payments and subscribe it to `payment.succeeded`. Copy that endpoint's signing secret to `DODO_PAYMENTS_WEBHOOK_KEY`. The handler verifies Dodo's Standard Webhooks signature on the raw request body and maps the signed product ID to the plan before updating `profiles.plan` and `profiles.blue_tick`.

The signed payment payload must include `data.metadata.user_id` with the matching Supabase auth UUID. This frontend currently has no Supabase authentication or profile creation, so real per-user fulfillment is not complete until an authenticated user ID is attached to each checkout and its profile exists. Do not accept a user ID or plan from an unauthenticated browser as proof of purchase.

Serve the static page locally with `npx serve .`; deploy the project to Vercel for `/api/webhook`.

## Push to GitHub
```bash
git init -b main
git add .
git commit -m "Initial commit: Define Aura SaaS"
git remote add origin https://github.com/dhanrajsardar/defineaura.git
git push -u origin main
```
