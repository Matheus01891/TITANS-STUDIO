const crypto = require('crypto');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 8_000;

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

function asCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return NaN;
  return Math.round(number * 100);
}

function brl(cents) {
  return (cents / 100).toFixed(2);
}

async function supabaseFetch(url, key, path, options = {}) {
  return fetch(`${url.replace(/\/+$/, '')}${path}`, {
    ...options,
    headers: {
      apikey: key,
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(12_000),
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Método não permitido.' });
  }
  if (!sameSite(req)) return json(res, 403, { error: 'Origem não permitida.' });

  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!mpToken || !webhookSecret) {
    return json(res, 503, { error: 'O Checkout Pro ainda está sendo configurado. A loja não iniciou nenhuma cobrança.' });
  }
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(res, 503, { error: 'A conexão segura com o banco de dados ainda não está completa.' });
  }

  let rawBody;
  try {
    rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) return json(res, 413, { error: 'Solicitação muito grande.' });
  } catch {
    return json(res, 400, { error: 'Não foi possível ler a solicitação.' });
  }
  const body = bodyOf(req);
  const framework = String(body.framework || '').trim().slice(0, 40);
  const incoming = Array.isArray(body.items) ? body.items : [];
  const couponCode = String(body.couponCode || '').trim().toUpperCase();
  if (couponCode && !/^[A-Z0-9_-]{3,30}$/.test(couponCode)) return json(res, 400, { error: 'Código de cupom inválido.' });
  if (!framework || !['ESX', 'QBCore', 'Outro/independente', 'Não se aplica'].includes(framework)) {
    return json(res, 400, { error: 'Selecione o framework do servidor antes de continuar.' });
  }
  if (!incoming.length || incoming.length > 20) return json(res, 400, { error: 'O carrinho está vazio ou contém itens demais.' });

  const itemsById = new Map();
  for (const item of incoming) {
    const rawId = String(item?.productId || '').trim();
    const id = rawId.startsWith('product-') ? rawId.slice(8) : rawId;
    const quantity = Number(item?.quantity);
    if (!UUID_RE.test(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return json(res, 400, { error: 'Há um produto ou quantidade inválida no carrinho. Atualize a página e tente novamente.' });
    }
    itemsById.set(id, (itemsById.get(id) || 0) + quantity);
  }
  if ([...itemsById.values()].some(quantity => quantity > 99)) return json(res, 400, { error: 'A quantidade máxima por produto é 99.' });

  const authorization = String(req.headers?.authorization || '');
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken || accessToken.length > 8_000) return json(res, 401, { error: 'Entre na sua conta antes de finalizar a compra.' });

  try {
    const userResponse = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userResponse.ok) return json(res, 401, { error: 'Sua sessão expirou. Entre novamente na sua conta.' });
    const user = await userResponse.json().catch(() => ({}));
    if (!user.id || !user.email) return json(res, 401, { error: 'Não foi possível validar o e-mail da sua conta.' });

    const ids = [...itemsById.keys()];
    const productQuery = new URLSearchParams({
      select: 'id,name,price_brl,published',
      id: `in.(${ids.join(',')})`,
      published: 'eq.true',
    });
    const productResponse = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/products?${productQuery}`);
    if (!productResponse.ok) throw new Error(`Supabase products HTTP ${productResponse.status}`);
    const products = await productResponse.json();
    if (!Array.isArray(products) || products.length !== ids.length) {
      return json(res, 400, { error: 'Um ou mais scripts não estão publicados para venda. Atualize o catálogo e tente novamente.' });
    }

    const productById = new Map(products.map(product => [product.id, product]));
    let discountPercent = 0;
    if (couponCode) {
      const couponQuery = new URLSearchParams({ select: 'code,discount_percent,active,starts_at,expires_at', code: `eq.${couponCode}`, active: 'eq.true', limit: '1' });
      const couponResponse = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/coupons?${couponQuery}`);
      if (!couponResponse.ok) throw new Error(`Supabase coupons HTTP ${couponResponse.status}`);
      const [coupon] = await couponResponse.json();
      const now = Date.now();
      if (!coupon || (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) || (coupon.expires_at && new Date(coupon.expires_at).getTime() < now)) {
        return json(res, 400, { error: 'O cupom não existe, está inativo ou expirou.' });
      }
      discountPercent = Number(coupon.discount_percent);
      if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 90) return json(res, 400, { error: 'O cupom possui uma configuração inválida.' });
    }
    const normalizedItems = [];
    let subtotalCents = 0;
    let totalCents = 0;
    for (const [id, quantity] of itemsById) {
      const product = productById.get(id);
      const originalUnitCents = asCents(product?.price_brl);
      if (!product || !Number.isSafeInteger(originalUnitCents) || originalUnitCents <= 0) {
        return json(res, 400, { error: 'Um produto tem preço inválido ou não está disponível.' });
      }
      const unitCents = discountPercent ? Math.max(1, Math.round(originalUnitCents * (100 - discountPercent) / 100)) : originalUnitCents;
      subtotalCents += originalUnitCents * quantity;
      totalCents += unitCents * quantity;
      normalizedItems.push({
        product_id: id,
        product_name: String(product.name).slice(0, 180),
        quantity,
        unit_price_brl: brl(unitCents),
        mpItem: { title: String(product.name).slice(0, 180), unit_price: brl(unitCents), quantity },
      });
    }
    const discountCents = Math.max(0, subtotalCents - totalCents);
    if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return json(res, 400, { error: 'O valor total do pedido é inválido.' });

    const code = `TS-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const orderInsert = await supabaseFetch(supabaseUrl, serviceKey, '/rest/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({
        user_id: user.id,
        code,
        status: 'pending',
        currency: 'BRL',
        framework,
        total_brl: brl(totalCents),
        coupon_code: couponCode || null,
        discount_brl: brl(discountCents),
      }),
    });
    const insertedOrders = await orderInsert.json().catch(() => []);
    const localOrder = Array.isArray(insertedOrders) ? insertedOrders[0] : null;
    if (!orderInsert.ok || !localOrder?.id) {
      console.error('Não foi possível registrar pedido pendente no Supabase:', orderInsert.status);
      return json(res, 503, { error: 'Não foi possível registrar seu pedido. Nenhuma cobrança foi iniciada.' });
    }

    const itemInsert = await supabaseFetch(supabaseUrl, serviceKey, '/rest/v1/order_items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(normalizedItems.map(item => ({
        order_id: localOrder.id,
        product_id: item.product_id,
        product_name: item.product_name,
        quantity: item.quantity,
        unit_price_brl: item.unit_price_brl,
      }))),
    });
    if (!itemInsert.ok) {
      await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?id=eq.${localOrder.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'cancelled' }),
      }).catch(() => null);
      console.error('Não foi possível registrar os itens do pedido:', itemInsert.status);
      return json(res, 503, { error: 'Não foi possível registrar os itens do pedido. Nenhuma cobrança foi iniciada.' });
    }

    // The same-site check above validates Origin against the request host. Use it so
    // Vercel Preview checkouts return to the exact preview deployment being tested.
    const requestOrigin = new URL(req.headers.origin).origin;
    const siteUrl = requestOrigin.replace(/\/+$/, '');
    const returnUrl = `${siteUrl}/conta.html?pedido=${encodeURIComponent(code)}&pagamento=`;
    const mpPayload = {
      type: 'online',
      processing_mode: 'manual',
      capture_mode: 'automatic_async',
      total_amount: brl(totalCents),
      external_reference: code,
      description: `Compra TITANS STUDIO ${code}`,
      payer: { email: user.email },
      items: normalizedItems.map(item => item.mpItem),
      config: {
        online: {
          success_url: `${returnUrl}aprovado`,
          failure_url: `${returnUrl}recusado`,
          pending_url: `${returnUrl}pendente`,
          auto_return: 'approved',
        },
      },
    };

    const mpResponse = await fetch('https://api.mercadopago.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(mpPayload),
      signal: AbortSignal.timeout(20_000),
    });
    const mpOrder = await mpResponse.json().catch(() => ({}));
    if (!mpResponse.ok || !mpOrder.id || !mpOrder.checkout_url) {
      await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?id=eq.${localOrder.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'cancelled' }),
      }).catch(() => null);
      console.error('Mercado Pago recusou a criação da order:', mpResponse.status, mpOrder?.message || mpOrder?.error || 'sem detalhe');
      return json(res, 502, { error: 'O Mercado Pago não conseguiu iniciar o checkout. Nenhuma cobrança foi confirmada. Tente novamente.' });
    }

    const checkoutUrl = new URL(mpOrder.checkout_url);
    if (checkoutUrl.protocol !== 'https:' || !/(^|\.)mercadopago\.com(\.br)?$/i.test(checkoutUrl.hostname) && !/(^|\.)mercadopago\.com\.br$/i.test(checkoutUrl.hostname)) {
      console.error('Mercado Pago retornou checkout_url fora do domínio esperado.');
      return json(res, 502, { error: 'O Mercado Pago retornou um endereço de checkout inválido.' });
    }

    const updateOrder = await supabaseFetch(supabaseUrl, serviceKey, `/rest/v1/orders?id=eq.${localOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ payment_reference: String(mpOrder.id) }),
    });
    if (!updateOrder.ok) {
      console.error('Order do Mercado Pago criada, mas não foi possível salvar sua referência no banco:', updateOrder.status);
      return json(res, 503, { error: 'O checkout foi criado, mas precisamos sincronizar seu pedido. Entre em contato com o suporte antes de tentar novamente.', orderCode: code });
    }

    return json(res, 200, { ok: true, orderCode: code, checkoutUrl: checkoutUrl.toString() });
  } catch (error) {
    console.error('Falha ao iniciar Checkout Pro:', error.message);
    return json(res, 503, { error: 'Não foi possível iniciar o pagamento agora. Nenhuma confirmação de cobrança foi registrada.' });
  }
};
