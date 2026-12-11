function sendJson(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function ensureProfile(user, supabaseUrl, serviceRoleKey) {
  const profileUrl = new URL('/rest/v1/profiles', supabaseUrl);
  profileUrl.searchParams.set('id', `eq.${user.id}`);
  profileUrl.searchParams.set('select', 'id');
  const headers = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
  const existing = await fetch(profileUrl, { headers });
  if (!existing.ok) throw new Error('Supabase profile lookup failed');
  if ((await existing.json()).length) return;

  const emailName = (user.email || '').split('@')[0].replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 60);
  const response = await fetch(new URL('/rest/v1/profiles', supabaseUrl), {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: user.id,
      name: emailName || 'New Member',
      handle: `user-${user.id}`,
      plan: 'free',
      blue_tick: false
    })
  });
  if (!response.ok) throw new Error('Supabase profile creation failed');
}

module.exports = async function createCheckout(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const tokenMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  const plan = req.body && req.body.plan;
  if (!tokenMatch || !['monthly', 'lifetime'].includes(plan)) {
    return sendJson(res, 400, { error: 'Sign in and select a valid plan' });
  }

  const {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
    DODO_PAYMENTS_API_KEY: dodoApiKey,
    DODO_MONTHLY_PRODUCT_ID: monthlyProductId,
    DODO_LIFETIME_PRODUCT_ID: lifetimeProductId,
    APP_URL: appUrl,
    DODO_PAYMENTS_ENVIRONMENT: environment
  } = process.env;
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !dodoApiKey ||
      !monthlyProductId || !lifetimeProductId || !appUrl ||
      !['test_mode', 'live_mode'].includes(environment)) {
    return sendJson(res, 500, { error: 'Payment service is not configured' });
  }

  let baseUrl;
  try {
    baseUrl = new URL(appUrl);
    if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost') throw new Error();
  } catch {
    return sendJson(res, 500, { error: 'APP_URL must be a valid HTTPS URL' });
  }

  try {
    const userResponse = await fetch(new URL('/auth/v1/user', supabaseUrl), {
      headers: { apikey: anonKey, Authorization: `Bearer ${tokenMatch[1]}` }
    });
    if (!userResponse.ok) return sendJson(res, 401, { error: 'Sign in to continue' });
    const user = await userResponse.json();
    if (!user.id || !user.email) return sendJson(res, 401, { error: 'Your account email is unavailable' });
    await ensureProfile(user, supabaseUrl, serviceRoleKey);

    const checkoutResponse = await fetch(
      `${environment === 'test_mode' ? 'https://test' : 'https://live'}.dodopayments.com/checkouts`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${dodoApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_cart: [{ product_id: plan === 'monthly' ? monthlyProductId : lifetimeProductId, quantity: 1 }],
          customer: { email: user.email },
          metadata: { user_id: user.id },
          return_url: new URL('/?payment=return', baseUrl).toString(),
          cancel_url: new URL('/?payment=cancelled', baseUrl).toString()
        })
      }
    );
    if (!checkoutResponse.ok) {
      console.error('Dodo checkout request failed:', checkoutResponse.status, await checkoutResponse.text());
      return sendJson(res, 502, { error: 'Could not create checkout. Please try again.' });
    }
    const checkout = await checkoutResponse.json();
    if (typeof checkout.checkout_url !== 'string' || !checkout.checkout_url.startsWith('https://')) {
      console.error('Dodo checkout response did not contain a valid checkout URL');
      return sendJson(res, 502, { error: 'Payment provider returned an invalid checkout session' });
    }
    return sendJson(res, 200, { checkout_url: checkout.checkout_url });
  } catch (error) {
    console.error('Checkout creation failed:', error);
    return sendJson(res, 502, { error: 'Could not create checkout. Please try again.' });
  }
};
