const { timingSafeEqual } = require('node:crypto');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sendJson(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function hasValidSecret(req, secret) {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function parseBody(body) {
  if (typeof body === 'string') return JSON.parse(body);
  return body;
}

module.exports = async function webhook(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const webhookSecret = process.env.WEBHOOK_SECRET;
  if (!webhookSecret || webhookSecret.length < 32 || !hasValidSecret(req, webhookSecret)) {
    return sendJson(res, 401, { error: 'Unauthorized' });
  }

  let event;
  try {
    event = parseBody(req.body);
  } catch {
    return sendJson(res, 400, { error: 'Invalid JSON body' });
  }

  const data = event && event.data;
  if (
    !event ||
    event.type !== 'payment.succeeded' ||
    !event.event_id ||
    !data ||
    data.status !== 'paid' ||
    !UUID_PATTERN.test(data.user_id || '') ||
    !['monthly', 'lifetime'].includes(data.plan)
  ) {
    return sendJson(res, 400, { error: 'Invalid or unsupported payment event' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return sendJson(res, 500, { error: 'Webhook is not configured' });
  }

  let profilesUrl;
  try {
    profilesUrl = new URL('/rest/v1/profiles', supabaseUrl);
    profilesUrl.searchParams.set('id', `eq.${data.user_id}`);
  } catch {
    return sendJson(res, 500, { error: 'Webhook is not configured' });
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
      body: JSON.stringify({ plan: data.plan, blue_tick: true })
    });

    if (!response.ok) return sendJson(res, 502, { error: 'Profile update failed' });

    const updatedProfiles = await response.json();
    if (!Array.isArray(updatedProfiles) || updatedProfiles.length === 0) {
      return sendJson(res, 404, { error: 'Profile not found' });
    }

    return sendJson(res, 200, { received: true, event_id: event.event_id });
  } catch {
    return sendJson(res, 502, { error: 'Profile update failed' });
  }
};