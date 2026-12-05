let sendPaidOrderEmail;
try {
  ({ sendPaidOrderEmail } = require('../lib/order-email'));
} catch {
  // A pasta lib/ não existe no repositório: sem ela, o e-mail fica como
  // não configurado e a consulta do pedido continua funcionando.
  sendPaidOrderEmail = async () => ({ status: 'not_configured', sentAt: null });
}

function json(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}

function bodyOf(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

function sameSite(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
  if (!origin || !host) return false;
  try { return new URL(origin).host.toLowerCase() === String(host).toLowerCase(); }
  catch { return false; }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Método não permitido.' });
  }
  if (!sameSite(req)) return json(res, 403, { error: 'Origem não permitida.' });

  const root = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!root || !anonKey || !serviceKey) return json(res, 503, { error: 'A consulta de pedidos ainda não está configurada.' });

  const code = String(bodyOf(req).orderCode || '').trim().toUpperCase();
  if (!/^TS-[A-F0-9]{12}$/.test(code)) return json(res, 400, { error: 'Código do pedido inválido.' });
  const accessToken = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken || accessToken.length > 8_000) return json(res, 401, { error: 'Entre na sua conta para acompanhar este pedido.' });

  try {
    const userResponse = await fetch(`${root.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userResponse.ok) return json(res, 401, { error: 'Sua sessão expirou. Entre novamente na sua conta.' });
    const user = await userResponse.json().catch(() => ({}));
    if (!user.id) return json(res, 401, { error: 'Não foi possível validar sua conta.' });

    const headers = { apikey: serviceKey };
    const orderQuery = new URLSearchParams({
      select: 'id,code,status,total_brl,currency,framework,created_at,paid_at,confirmation_email_sent_at,user_id',
      code: `eq.${code}`,
      user_id: `eq.${user.id}`,
      limit: '1',
    });
    const orderResponse = await fetch(`${root.replace(/\/+$/, '')}/rest/v1/orders?${orderQuery}`, {
      headers, signal: AbortSignal.timeout(12_000),
    });
    if (!orderResponse.ok) throw new Error(`Supabase order lookup HTTP ${orderResponse.status}`);
    const [order] = await orderResponse.json();
    if (!order) return json(res, 404, { error: 'Não encontramos esse pedido nesta conta.' });

    const itemQuery = new URLSearchParams({
      select: 'product_id,product_name,quantity,unit_price_brl',
      order_id: `eq.${order.id}`,
      order: 'id.asc',
    });
    const itemResponse = await fetch(`${root.replace(/\/+$/, '')}/rest/v1/order_items?${itemQuery}`, {
      headers, signal: AbortSignal.timeout(12_000),
    });
    if (!itemResponse.ok) throw new Error(`Supabase order items HTTP ${itemResponse.status}`);
    const items = await itemResponse.json();

    let emailStatus = process.env.RESEND_API_KEY && process.env.EMAIL_FROM ? 'not_sent' : 'not_configured';
    let emailSentAt = order.confirmation_email_sent_at || null;
    if (['paid', 'fulfilled'].includes(order.status) && !emailSentAt && emailStatus !== 'not_configured') {
      try {
        const email = await sendPaidOrderEmail({ root, serviceKey, order });
        emailStatus = email.status;
        emailSentAt = email.sentAt || null;
      } catch (error) {
        console.error('Falha ao enviar e-mail ao consultar pedido:', error.message);
        emailStatus = 'retry_pending';
      }
    } else if (emailSentAt) {
      emailStatus = 'sent';
    }

    return json(res, 200, {
      ok: true,
      order: {
        code: order.code,
        status: order.status,
        totalBrl: order.total_brl,
        currency: order.currency,
        framework: order.framework,
        createdAt: order.created_at,
        paidAt: order.paid_at,
      },
      items,
      emailStatus,
      emailSentAt,
    });
  } catch (error) {
    console.error('Falha ao consultar pedido:', error.message);
    return json(res, 503, { error: 'Não foi possível consultar o pedido agora. Tente novamente.' });
  }
};
