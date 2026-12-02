# TITANS STUDIO 2.1 — leia antes de publicar

Esta versão reúne a loja redesenhada, páginas individuais de produto, área do cliente, painel administrativo, cupons e a primeira implementação do Mercado Pago Checkout Pro pela API de Orders.

## O que está no projeto

- `index.html`: vitrine e carrinho.
- `produto.html`: página individual dinâmica para cada produto publicado.
- `checkout.html`: resumo do pedido, cupom e encaminhamento ao Mercado Pago.
- `conta.html`: login, histórico de pedidos e downloads autorizados.
- `admin.html`: cadastro/edição de produtos, upload privado, versões, pedidos, indicadores e cupons.
- `api/payment-create.js`: valida a sessão, busca preços no banco, cria pedido pendente e cria a Order no Mercado Pago.
- `api/mercadopago-webhook.js`: valida a assinatura, consulta a Order diretamente no Mercado Pago e atualiza o pedido local.
- `api/download.js`: libera link temporário somente para o dono de pedido pago e para produto que pertence ao pedido.
- `supabase/migrations/20261202_store_improvements.sql`: colunas de página de produto e estrutura de cupons.

## Estado atual conhecido

- O Access Token de teste `MERCADOPAGO_ACCESS_TOKEN` já foi adicionado pelo proprietário na Vercel, ambiente **Preview**.
- O token não está incluído neste ZIP nem deve ser enviado pelo chat ou commitado no GitHub.
- A integração ainda **não está pronta para produção**. O webhook e as variáveis do Supabase precisam ser conferidos no ambiente Preview, a migração precisa ser executada e uma compra de teste precisa ser validada de ponta a ponta.
- O catálogo ainda contém cards de demonstração. Eles não podem ser cobrados. Cadastre produtos reais no painel, com preços e arquivos verdadeiros, antes de testar uma compra.

## Próximas etapas — nesta ordem

1. **Vercel / Preview:** confirmar estas variáveis no projeto:
   - `MERCADOPAGO_ACCESS_TOKEN` — já configurada pelo proprietário; Access Token de teste.
   - `SUPABASE_URL` — URL do projeto Supabase.
   - `SUPABASE_ANON_KEY` — chave publishable/anon do Supabase.
   - `SUPABASE_SERVICE_ROLE_KEY` — chave secreta/service role, somente no servidor Vercel.
2. **Supabase:** executar `supabase/migrations/20261202_store_improvements.sql` no SQL Editor, depois de já ter aplicado `supabase/schema.sql`.
3. **Supabase Storage:** confirmar que existe o bucket `titans-deliveries` e que está marcado como **Private**.
4. **Mercado Pago:** publicar esta versão em Preview HTTPS; na aplicação TITANS STUDIO, configurar Webhooks no ambiente **Teste**, URL `https://SEU-DOMINIO-PREVIEW/api/mercadopago-webhook`, evento **Order (Mercado Pago)**; copiar a assinatura secreta para `MERCADOPAGO_WEBHOOK_SECRET` no ambiente Preview da Vercel.
5. **Vercel:** depois de adicionar/alterar variáveis, criar novo deploy Preview.
6. **Admin:** entrar em `admin.html` com a conta autorizada como dona; cadastrar produtos reais, preços, versões, imagens e arquivos de entrega privados.
7. **Teste ponta a ponta:** usar uma conta compradora de teste do Mercado Pago e conferir: pedido `pending`; retorno do checkout; webhook validado; pedido `paid` após confirmação consultada no Mercado Pago; download liberado somente para a conta compradora.

## Segurança

- Nunca coloque Access Token, assinatura secreta, chave service-role, senha ou token de bot em HTML, JavaScript do navegador, prints ou GitHub.
- Não use credenciais de produção enquanto o fluxo de teste não tiver sido aprovado.
- Não marque pedido como pago pelo retorno do navegador. O webhook assinado e a consulta server-side da Order são a fonte da verdade.
- Não publique scripts reais no repositório GitHub público. Os arquivos de entrega ficam no bucket privado do Supabase.

## Observação sobre dados reais

As páginas e os painéis estão implementados, mas precisam dos dados verdadeiros da loja. Descrições, compatibilidade, licenças, políticas, imagens, preços e arquivos de scripts devem ser preenchidos pelo proprietário antes de abrir as vendas.
