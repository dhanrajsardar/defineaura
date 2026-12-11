# DEFINE AURA

Build the Life You Want — Through Challenges, Pressure & Limits.

## Payments setup

The app uses Supabase email/password authentication, a server-created Dodo Payments checkout session, and a signed Dodo webhook to grant plans. The browser never grants paid access itself.

1. Create a Supabase project. Set the deployed URL in **Authentication → URL Configuration**; allow it as a redirect URL. If email confirmation is on, confirm before signing in.
2. Run `supabase-schema.sql` in the Supabase SQL Editor. It creates profile policies and prevents users from changing their own plan/tick.
3. In Dodo, create a **$4.99/month subscription** and a **$49 one-time** product. The monthly product should renew monthly and use Dodo's 20-year subscription term (its recommended renew-until-cancel maximum). Create an API key with checkout creation access and copy both product IDs.
4. Put `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `config.js`. Do not expose service-role, Dodo API, or webhook secrets there.
5. Add these server-only variables to Vercel. Keep test credentials with `test_mode`; production uses the live API key, live product IDs, and `live_mode`.

   ```text
   APP_URL=https://your-deployed-domain
   SUPABASE_URL=...
   SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...
   DODO_PAYMENTS_API_KEY=...
   DODO_PAYMENTS_ENVIRONMENT=test_mode
   DODO_MONTHLY_PRODUCT_ID=...
   DODO_LIFETIME_PRODUCT_ID=...
   DODO_PAYMENTS_WEBHOOK_KEY=...
   ```

6. Deploy to Vercel. In Dodo **Developer → Webhooks**, add `https://<your-domain>/api/webhook`, subscribe to `payment.succeeded`, `subscription.on_hold`, `subscription.expired`, `subscription.failed`, and `subscription.cancelled`, then save its signing secret as `DODO_PAYMENTS_WEBHOOK_KEY`.
7. Test new-user signup and both plans in Dodo test mode before switching Vercel to live credentials. Only the signed webhook grants access; the payment return page merely refreshes profile status.

The checkout API verifies the Supabase access token, selects product IDs from server configuration, and attaches the authenticated user UUID to Dodo metadata. The webhook verifies Dodo's Standard Webhooks signature and fulfills the profile. Monthly entitlements are removed on failed, expired, or on-hold subscriptions; a cancellation keeps paid access until the subscription expires.

`api/checkout.js` and `api/webhook.js` run as Vercel functions. `npx serve .` serves only the static page; payments need the deployed APIs and configured secrets.

## Project structure
- `index.html` — Define Aura frontend, onboarding, authentication, and paywall
- `config.js` — Public Supabase URL and anon key
- `api/checkout.js` — Authenticated Dodo checkout endpoint
- `api/webhook.js` — Signed payment fulfillment
- `supabase-schema.sql` — Profiles, RLS, and entitlement protection
- `assets/` — Logo, star, and horizon artwork
