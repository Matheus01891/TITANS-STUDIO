// Função consolidada: acompanhamento de pedido + retomada de pagamento.
//
// O plano Hobby da Vercel permite no máximo 12 Serverless Functions por
// deploy. A pasta api/ já tinha 11 funções; adicionar order-status e
// payment-resume como arquivos separados estourou o limite (13) e o deploy
// falhou. Por isso as duas ações vivem nesta única função:
//
//   POST /api/order-status                 -> acompanhamento do pedido
//   POST /api/order-status?action=resume   -> retomada do pagamento
//   POST /api/payment-resume               -> idem, via rewrite no vercel.json
//
// Não recriar api/payment-resume.js: isso volta a estourar o limite.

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

async function orderStatusHandler(req, res) {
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

async function supabaseFetch(url, key, path) {
  return fetch(`${url.replace(/\/+$/, '')}${path}`, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(12_000),
  });
}

async function paymentResumeHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Método não permitido.' });
  }
  if (!sameSite(req)) return json(res, 403, { error: 'Origem não permitida.' });

  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!supabaseUrl || !anonKey || !serviceKey || !mpToken) {
    return json(res, 503, { error: 'A retomada do pagamento ainda não está configurada.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const code = String(body.orderCode || '').trim().toUpperCase();
    if (!/^TS-[A-F0-9]{12}$/.test(code)) return json(res, 400, { error: 'Código do pedido inválido.' });

    const bearer = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!bearer || bearer.length > 8_000) return json(res, 401, { error: 'Entre na sua conta para continuar o pagamento.' });
    const userResponse = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userResponse.ok) return json(res, 401, { error: 'Sua sessão expirou. Entre novamente.' });
    const user = await userResponse.json().catch(() => ({}));
    if (!user.id) return json(res, 401, { error: 'Não foi possível validar sua conta.' });

    const query = new URLSearchParams({
      select: 'id,code,status,total_brl,payment_reference,user_id',
      code: `eq.${code}`,
      user_id: `eq.${user.id}`,
      status: 'eq.pending',
      limit: '1',
    });
    const orderResponse = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?${query}`);
    if (!orderResponse.ok) throw new Error(`Supabase order lookup HTTP ${orderResponse.status}`);
    const [order] = await orderResponse.json();
    if (!order?.payment_reference) return json(res, 404, { error: 'Este pedido não possui um pagamento pendente que possa ser retomado.' });

    const mpResponse = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(order.payment_reference)}`, {
      headers: { Authorization: `Bearer ${mpToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    const mpOrder = await mpResponse.json().catch(() => ({}));
    if (!mpResponse.ok) throw new Error(`Mercado Pago order lookup HTTP ${mpResponse.status}`);
    if (String(mpOrder.id) !== String(order.payment_reference) || mpOrder.external_reference !== code || Math.round(Number(mpOrder.total_amount) * 100) !== Math.round(Number(order.total_brl) * 100)) {
      return json(res, 409, { error: 'O pagamento não corresponde ao pedido desta conta.' });
    }
    const checkout = new URL(mpOrder.checkout_url || '');
    const allowedHost = /(^|\.)mercadopago\.com(\.br)?$/i.test(checkout.hostname);
    if (checkout.protocol !== 'https:' || !allowedHost) return json(res, 502, { error: 'O Mercado Pago não retornou um checkout válido.' });
    return json(res, 200, { ok: true, checkoutUrl: checkout.toString() });
  } catch (error) {
    console.error('Falha ao retomar pagamento:', error.message);
    return json(res, 503, { error: 'Não foi possível recuperar o checkout agora. Tente novamente.' });
  }
};

function requestedAction(req) {
  try {
    const url = new URL(req.url || '', 'http://localhost');
    const action = url.searchParams.get('action');
    if (action) return action;
    if (url.pathname.endsWith('/payment-resume')) return 'resume';
  } catch {}
  const action = bodyOf(req).action;
  return typeof action === 'string' ? action : '';
}

module.exports = async function handler(req, res) {
  const action = requestedAction(req);
  if (action === 'resume' || action === 'payment-resume') {
    return paymentResumeHandler(req, res);
  }
  return orderStatusHandler(req, res);
};
