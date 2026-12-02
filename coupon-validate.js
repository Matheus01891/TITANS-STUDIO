const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function json(res, status, body) { res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); return res.status(status).json(body); }
function sameSite(req) { const origin=req.headers?.origin, host=req.headers?.['x-forwarded-host']||req.headers?.host; if(!origin||!host)return false; try{return new URL(origin).host.toLowerCase()===String(host).toLowerCase()}catch{return false} }
function money(cents) { return (cents/100).toFixed(2); }
async function sbFetch(url,key,path) { return fetch(`${url.replace(/\/+$/,'')}${path}`,{headers:{apikey:key},signal:AbortSignal.timeout(10000)}); }
module.exports = async function handler(req,res) {
  if(req.method!=='POST'){res.setHeader('Allow','POST');return json(res,405,{error:'Método não permitido.'});}
  if(!sameSite(req))return json(res,403,{error:'Origem não permitida.'});
  const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return json(res,503,{error:'O catálogo ainda não está conectado ao banco seguro.'});
  try {
    const body=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{});
    const code=String(body.code||'').trim().toUpperCase();
    const ids=[...new Set((Array.isArray(body.items)?body.items:[]).map(x=>String(x.productId||'').replace(/^product-/,'')).filter(x=>UUID_RE.test(x)))];
    if(!/^[A-Z0-9_-]{3,30}$/.test(code)||!ids.length||ids.length>20)return json(res,400,{error:'Informe um cupom e produtos válidos.'});
    const q=new URLSearchParams({select:'id,code,discount_percent,active,starts_at,expires_at',code:`eq.${code}`,active:'eq.true',limit:'1'});
    const cr=await sbFetch(url,key,`/rest/v1/coupons?${q}`); if(!cr.ok)throw new Error(`Coupons HTTP ${cr.status}`);
    const [coupon]=await cr.json(); if(!coupon)return json(res,404,{error:'Cupom não encontrado ou inativo.'});
    const now=Date.now(); if(coupon.starts_at&&new Date(coupon.starts_at).getTime()>now)return json(res,400,{error:'Este cupom ainda não começou.'});
    if(coupon.expires_at&&new Date(coupon.expires_at).getTime()<now)return json(res,400,{error:'Este cupom expirou.'});
    const pq=new URLSearchParams({select:'id,price_brl',id:`in.(${ids.join(',')})`,published:'eq.true'});
    const pr=await sbFetch(url,key,`/rest/v1/products?${pq}`); if(!pr.ok)throw new Error(`Products HTTP ${pr.status}`);
    const products=await pr.json(); if(!Array.isArray(products)||products.length!==ids.length)return json(res,400,{error:'Um produto do carrinho não está mais disponível.'});
    const byId=new Map(products.map(p=>[p.id,p])); let subtotal=0,total=0; const percent=Number(coupon.discount_percent);
    if(!Number.isFinite(percent)||percent<=0||percent>90)return json(res,400,{error:'O cupom possui uma configuração inválida.'});
    for(const item of body.items){const id=String(item.productId||'').replace(/^product-/,'');if(!byId.has(id))continue;const qty=Number(item.quantity);if(!Number.isInteger(qty)||qty<1||qty>99)return json(res,400,{error:'Quantidade inválida.'});const unit=Math.round(Number(byId.get(id).price_brl)*100);if(!Number.isSafeInteger(unit)||unit<=0)return json(res,400,{error:'Preço de produto inválido.'});subtotal+=unit*qty;total+=Math.max(1,Math.round(unit*(100-percent)/100))*qty;}
    const discount=Math.max(0,subtotal-total); if(!subtotal||total<=0)return json(res,400,{error:'O valor do carrinho não permite aplicar este cupom.'});
    return json(res,200,{valid:true,code,discountPercent:percent,subtotal:money(subtotal),discount:money(discount),total:money(total)});
  } catch(error){console.error('Coupon validation failed:',error.message);return json(res,503,{error:'Não foi possível validar o cupom agora.'});}
};
