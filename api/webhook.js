const { createHmac, timingSafeEqual } = require('node:crypto');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_WEBHOOK_AGE_SECONDS = 300;

function sendJson(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function readRawBody(req) {
  const chunks = [];
  let length = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > MAX_BODY_BYTES) throw new RangeError('Webhook body too large');
    chunks.push(buffer);
  }

  return Buffer.concat(chunks).toString('utf8');
}

function verifyDodoSignature(headers, rawBody, secret) {
  const webhookId = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatureHeader = headers['webhook-signature'];
  const timestampSeconds = Number(timestamp);

  if (
    typeof webhookId !== 'string' ||
    typeof signatureHeader !== 'string' ||
    !Number.isInteger(timestampSeconds) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > MAX_WEBHOOK_AGE_SECONDS
  ) return false;

  const encodedSecret = secret.replace(/^whsec_/, '');
  const signingKey = Buffer.from(encodedSecret, 'base64');
  if (signingKey.length === 0) return false;

  const signedContent = `${webhookId}.${timestamp}.${rawBody}`;
  const expected = createHmac('sha256', signingKey).update(signedContent).digest();
  return signatureHeader.split(' ').some((part) => {
    const [version, encodedSignature] = part.split(',', 2);
    if (version !== 'v1' || !encodedSignature) return false;

    const provided = Buffer.from(encodedSignature, 'base64');
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  });
}

function getProductIds(data) {
  const productIds = new Set();
  if (typeof data.product_id === 'string') productIds.add(data.product_id);
  if (Array.isArray(data.product_cart)) {
    for (const item of data.product_cart) {
      if (item && typeof item.product_id === 'string') productIds.add(item.product_id);
    }
  }
  return productIds;
}

module.exports = async function webhook(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch (error) {
    return sendJson(res, error instanceof RangeError ? 413 : 400, { error: 'Invalid webhook body' });
  }

  const webhookKey = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!webhookKey || !verifyDodoSignature(req.headers, rawBody, webhookKey)) {
    return sendJson(res, 401, { error: 'Invalid webhook signature' });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' });
  }

  if (!event || !event.data) {
    return sendJson(res, 200, { received: true, ignored: true });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return sendJson(res, 500, { error: 'Supabase is not configured' });
  }

  if (['subscription.on_hold', 'subscription.expired', 'subscription.failed'].includes(event.type)) {
    const subscriptionId = event.data.subscription_id;
    if (typeof subscriptionId !== 'string' || !subscriptionId) {
      return sendJson(res, 400, { error: 'Subscription event is missing its subscription ID' });
    }

    try {
      const profilesUrl = new URL('/rest/v1/profiles', supabaseUrl);
      profilesUrl.searchParams.set('subscription_id', `eq.${subscriptionId}`);
      profilesUrl.searchParams.set('plan', 'eq.monthly');
      const response = await fetch(profilesUrl, {
        method: 'PATCH',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({ plan: 'free', blue_tick: false, subscription_id: null })
      });
      if (!response.ok) return sendJson(res, 502, { error: 'Subscription update failed' });
      return sendJson(res, 200, { received: true });
    } catch {
      return sendJson(res, 502, { error: 'Subscription update failed' });
    }
  }

  if (event.type !== 'payment.succeeded') {
    return sendJson(res, 200, { received: true, ignored: true });
  }

  const data = event.data;
  const userId = data && data.metadata && data.metadata.user_id;
  if (!data || data.payload_type !== 'Payment' || !UUID_PATTERN.test(userId || '')) {
    return sendJson(res, 400, { error: 'Payment is missing a valid metadata.user_id' });
  }

  const monthlyProductId = process.env.DODO_MONTHLY_PRODUCT_ID;
  const lifetimeProductId = process.env.DODO_LIFETIME_PRODUCT_ID;
  const productIds = getProductIds(data);
  if (!monthlyProductId || !lifetimeProductId) {
    return sendJson(res, 500, { error: 'Dodo products are not configured' });
  }

  const isMonthly = productIds.has(monthlyProductId);
  const isLifetime = productIds.has(lifetimeProductId);
  if (isMonthly === isLifetime) {
    return sendJson(res, 400, { error: 'Payment product does not match one configured plan' });
  }

  let profilesUrl;
  try {
    profilesUrl = new URL('/rest/v1/profiles', supabaseUrl);
    profilesUrl.searchParams.set('id', `eq.${userId}`);
  } catch {
    return sendJson(res, 500, { error: 'Supabase is not configured' });
  }

  try {
    const response = await fetch(profilesUrl, {
      method: 'PATCH',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({
        plan: isLifetime ? 'lifetime' : 'monthly',
        blue_tick: true,
        subscription_id: isMonthly && typeof data.subscription_id === 'string' ? data.subscription_id : null
      })
    });

    if (!response.ok) return sendJson(res, 502, { error: 'Profile update failed' });

    const updatedProfiles = await response.json();
    if (!Array.isArray(updatedProfiles) || updatedProfiles.length === 0) {
      return sendJson(res, 404, { error: 'Supabase profile not found' });
    }

    return sendJson(res, 200, { received: true, webhook_id: req.headers['webhook-id'] });
  } catch {
    return sendJson(res, 502, { error: 'Profile update failed' });
  }
};

module.exports.config = { api: { bodyParser: false } };