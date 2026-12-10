# DEFINE AURA

Build the Life You Want — Through Challenges, Pressure & Limits.

## Project Structure
- `index.html` — Complete Define Aura frontend (Landing, Paywall, Onboarding, Today, Club, Journey, Aura Card)
- `assets/` — Transparent Define Aura logo, Never Give Up star, and cobalt horizon background
- `config.js` — Drop in your live payment checkout URLs (`$4.99/mo` & `$49` Lifetime) and Supabase keys
- `supabase-schema.sql` — Ready-to-run PostgreSQL schema & RLS policies for Supabase
- `api/webhook.js` — Vercel payment webhook endpoint

## Configuration
Copy the four public values from `.env.example` into `config.js` and set them in Vercel as needed. The static page reads `config.js` directly; it does not load `.env` files. Set `SUPABASE_SERVICE_ROLE_KEY` and a random `WEBHOOK_SECRET` of at least 32 characters only as server-side Vercel environment variables. Never put either secret in `config.js`.

Apply `supabase-schema.sql` to your Supabase project. Configure the payment provider to POST this normalized JSON to `/api/webhook` with `Authorization: Bearer <WEBHOOK_SECRET>`:

```json
{
	"event_id": "provider-event-id",
	"type": "payment.succeeded",
	"data": {
		"status": "paid",
		"user_id": "Supabase-auth-user-UUID",
		"plan": "monthly"
	}
}
```

Use `lifetime` for the Lifetime plan. The provider must supply the matching Supabase auth user UUID and support the documented authorization header and payload, directly or through a webhook adapter. The endpoint updates `profiles.plan` and sets `profiles.blue_tick` to `true` using the server-only service role key.

Serve the static page locally with `npx serve .`; deploy the project to Vercel for `/api/webhook`.

## Push to GitHub
```bash
git init -b main
git add .
git commit -m "Initial commit: Define Aura SaaS"
git remote add origin https://github.com/dhanrajsardar/defineaura.git
git push -u origin main
```
