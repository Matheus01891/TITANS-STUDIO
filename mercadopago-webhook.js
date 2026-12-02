const crypto = require('crypto');
const { sendPaidOrderEmail } = require('../lib/order-email');

function json(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}

function verifySignature(signatureHeader, requestId, dataId, secret) {
  if (!signatureHeader || !secret) return false;
  const parts = Object.fromEntries(signatureHeader.split(',').map(part => {
    const [key, ...value] = part.trim().split('=');
    return [key, value.join('=')];
  }));
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !/^\d+$/.test(ts) || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) return false;

  const fields = [];
  if (dataId) fields.push(`id:${String(dataId).toLowerCase()}`);
  if (requestId) fields.push(`request-id:${requestId}`);
  fields.push(`ts:${ts}`);
  const manifest = `${fields.join(';')};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const expectedBuffer = Buffer.from(expected, 'hex');
  const receivedBuffer = Buffer.from(v1, 'hex');
  return expectedBuffer.length === receivedBuffer.length && crypto.timingSafeEqual(expectedBuffer, receivedBuffer);
}

async function supabaseFetch(url, key, path, options = {}) {
  return fetch(`${url.replace(/\/+$/, '')}${path}`, {
    ...options,
    headers: { apikey: key, ...(options.headers || {}) },
    signal: AbortSignal.timeout(12_000),
  });
}

function cents(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Método não permitido.' });
  }

  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !mpToken || !supabaseUrl || !serviceKey) {
    return json(res, 503, { error: 'Webhook ainda não configurado.' });
  }

  try {
    const requestUrl = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
    const dataId = requestUrl.searchParams.get('data.id') || '';
    const type = requestUrl.searchParams.get('type') || '';
    const requestId = String(req.headers['x-request-id'] || '');
    const signature = String(req.headers['x-signature'] || '');
    if (type && type !== 'order') return json(res, 200, { received: true, ignored: true });
    if (!dataId || !requestId || !verifySignature(signature, requestId, dataId, secret)) {
      return json(res, 401, { error: 'Assinatura do webhook inválida.' });
    }

    const mpResponse = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(dataId)}`, {
      headers: { Authorization: `Bearer ${mpToken}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    const mpOrder = await mpResponse.json().catch(() => ({}));
    if (!mpResponse.ok) {
      console.error('Não foi possível consultar a order notificada no Mercado Pago:', mpResponse.status);
      return json(res, 503, { error: 'Não foi possível consultar a order no Mercado Pago.' });
    }

    const code = String(mpOrder.external_reference || '').trim();
    if (!code || !/^TS-[A-F0-9]{12}$/.test(code)) return json(res, 200, { received: true, ignored: true });

    const query = new URLSearchParams({ select: 'id,code,status,total_brl,payment_reference,user_id,confirmation_email_sent_at', code: `eq.${code}`, limit: '1' });
    const orderResponse = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?${query}`);
    if (!orderResponse.ok) throw new Error(`Supabase order lookup HTTP ${orderResponse.status}`);
    const rows = await orderResponse.json();
    const localOrder = rows[0];
    if (!localOrder) return json(res, 200, { received: true, ignored: true });

    // Never trust the webhook payload alone: fetch the order directly from Mercado Pago
    // and compare its order id, external reference and total with the local order.
    if (String(mpOrder.id) !== dataId || cents(mpOrder.total_amount) !== cents(localOrder.total_brl)) {
      console.error('Order do Mercado Pago não corresponde ao pedido local:', code);
      return json(res, 409, { error: 'A order recebida não corresponde ao pedido local.' });
    }

    let nextStatus = null;
    if (mpOrder.status === 'processed' && mpOrder.status_detail === 'partially_refunded') {
      if (['pending', 'paid', 'fulfilled'].includes(localOrder.status)) nextStatus = 'partially_refunded';
    } else if (mpOrder.status === 'processed' && cents(mpOrder.total_paid_amount) >= cents(localOrder.total_brl)) {
      if (localOrder.status === 'pending') nextStatus = 'paid';
    } else if (mpOrder.status === 'refunded') {
      if (['paid', 'fulfilled', 'partially_refunded'].includes(localOrder.status)) nextStatus = 'refunded';
    } else if (['canceled', 'failed'].includes(mpOrder.status)) {
      if (localOrder.status === 'pending') nextStatus = 'cancelled';
    }

    const patch = { payment_reference: String(mpOrder.id) };
    if (nextStatus) {
      patch.status = nextStatus;
      if (nextStatus === 'paid') patch.paid_at = new Date().toISOString();
    }
    const updateResponse = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?id=eq.${localOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    });
    if (!updateResponse.ok) throw new Error(`Supabase order update HTTP ${updateResponse.status}`);

    const finalStatus = nextStatus || localOrder.status;
    let emailStatus = 'not_configured';
    if (['paid', 'fulfilled'].includes(finalStatus) && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
      try {
        const email = await sendPaidOrderEmail({ root: supabaseUrl, serviceKey, order: {
          ...localOrder,
          status: finalStatus,
          confirmation_email_sent_at: localOrder.confirmation_email_sent_at || null,
        } });
        emailStatus = email.status;
      } catch (emailError) {
        // Return a retryable response. The payment webhook may be delivered again,
        // and the email helper uses an idempotency key to avoid duplicate messages.
        console.error('Falha ao enviar e-mail de confirmação do pedido:', emailError.message);
        return json(res, 503, { error: 'Pagamento atualizado, mas o e-mail de confirmação ainda não foi enviado.' });
      }
    }

    return json(res, 200, { received: true, updated: Boolean(nextStatus), status: finalStatus, emailStatus });
  } catch (error) {
    console.error('Falha ao processar webhook do Mercado Pago:', error.message);
    return json(res, 503, { error: 'Não foi possível processar a notificação agora.' });
  }
};
