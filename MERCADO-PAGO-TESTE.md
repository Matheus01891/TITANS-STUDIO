# TITANS STUDIO — Checkout Pro (ambiente de teste)

Esta versão integra o Checkout Pro pela API de Orders. Ela ainda não deve ser usada para receber pagamentos reais.

## Variáveis na Vercel

Configure as variáveis no projeto Vercel com o ambiente **Preview** selecionado:

| Variável | Origem | Observação |
|---|---|---|
| `MERCADOPAGO_ACCESS_TOKEN` | Credenciais de teste do Mercado Pago | Já foi adicionada pelo proprietário da loja. Não publicar no GitHub. |
| `MERCADOPAGO_WEBHOOK_SECRET` | Configuração de Webhooks da aplicação no Mercado Pago | Adicionar depois de publicar esta versão em um Preview HTTPS. |
| `SUPABASE_URL` | Project URL do Supabase | Necessária para autenticação e banco. |
| `SUPABASE_ANON_KEY` | Chave Publishable/anon do Supabase | Necessária para validar a sessão do comprador. |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave Secret/service-role do Supabase | Segredo usado somente pelas funções API. Nunca expor ao navegador. |

Não coloque Access Tokens, chaves secretas, senhas ou credenciais no HTML, JavaScript do navegador ou repositório GitHub.

## Configurar o Webhook de teste

1. Publique esta versão em uma implantação **Preview** da Vercel.
2. No painel de desenvolvedores do Mercado Pago, abra a aplicação `TITANS STUDIO` e entre em **Webhooks**.
3. Selecione o ambiente **Teste**.
4. Cadastre como URL de notificação:

   `https://SEU-DOMINIO-PREVIEW.vercel.app/api/mercadopago-webhook`

5. Selecione o evento de **Order (Mercado Pago)** e salve.
6. Revele a **assinatura secreta** gerada para a aplicação. Copie-a diretamente para a Vercel, na variável `MERCADOPAGO_WEBHOOK_SECRET`, com ambiente **Preview**.
7. Depois de salvar ou alterar variáveis na Vercel, gere um novo deploy Preview para que as funções recebam os valores.

A URL deve ser HTTPS e usar o domínio Preview publicado. Não use o domínio de produção enquanto estiver com credenciais de teste.

## Atualizar o banco para os recursos de loja

Antes de publicar esta versão, abra o Supabase → SQL Editor e execute o arquivo `supabase/migrations/20261202_store_improvements.sql`. Ele adiciona os detalhes das páginas de produto, os campos de cupom no pedido e a tabela de cupons.

Depois, use `/admin.html` para editar descrição completa, funcionalidades, requisitos, instalação, licença, suporte, imagem e galeria de cada produto. O painel também mostra indicadores de pedidos e permite criar/pausar cupons.

## Pré-requisitos de catálogo e entrega

- Os produtos precisam existir na tabela `products` do Supabase, estar publicados (`published = true`) e ter preço BRL positivo. Os produtos de demonstração em HTML não são cobrados; cadastre os produtos reais pelo painel.
- Cada produto precisa ter um UUID real e um `delivery_path` válido no bucket privado `titans-deliveries`.
- O pedido e os itens são criados no banco pelo servidor; o preço enviado pelo navegador é ignorado.
- A criação da cobrança exige sessão autenticada do Supabase e as variáveis de servidor acima.
- Downloads só são liberados quando o pedido está `paid` ou `fulfilled`.

Os produtos estáticos de demonstração do HTML não podem ser cobrados; a API os rejeita até que existam produtos reais publicados no Supabase.

## Fluxo implementado

- `POST /api/payment-create`: valida sessão, confere produtos/preços no Supabase, revalida o cupom no servidor, grava pedido pendente e cria a Order no Mercado Pago.
- `POST /api/coupon-validate`: verifica cupons ativos e calcula uma prévia usando os preços publicados; a API de cobrança faz a validação novamente.
- `POST /api/payment-resume`: permite que o cliente autenticado retome o checkout de um pedido pendente próprio, após o servidor consultar e conferir a Order correspondente no Mercado Pago.
- `POST /api/mercadopago-webhook`: valida HMAC da notificação, consulta a Order diretamente no Mercado Pago, compara referência e valor e só então atualiza o pedido local.
- Retorno do Checkout Pro: direciona para `conta.html`; o texto de retorno não é usado como prova de pagamento. O status do banco é a fonte da verdade.
- A chave `MERCADOPAGO_WEBHOOK_SECRET` é obrigatória para começar qualquer cobrança, para impedir pedidos sem uma rota de confirmação autenticada.

## Antes de produção

Não troque o Access Token de teste por um token de produção ainda. Primeiro faça compras de teste com compradores/cartões de teste do Mercado Pago e verifique:

1. pedido criado com status `pending` no Supabase;
2. retorno ao site após o checkout;
3. webhook recebido e assinatura validada;
4. pedido atualizado para `paid` apenas após confirmação no Mercado Pago;
5. download liberado somente para os produtos daquele pedido;
6. pedidos pendentes, cancelados, reembolsados e parcialmente reembolsados não liberam downloads.

A produção exige credenciais de produção, webhook de produção separado, domínio público definitivo, produtos/preços/arquivos reais e revisão das condições de venda, suporte e reembolso.
