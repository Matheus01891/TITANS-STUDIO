# TITANS STUDIO 2.2 — pós-pagamento e histórico

## O que mudou
- O Checkout Pro agora retorna para `pedido.html`, não para a tela de checkout.
- O retorno automático do Mercado Pago foi configurado para todos os resultados (`auto_return: all`), e a página consulta o status real no Supabase.
- A página de pedido mostra o código, o status, os produtos e os botões de download quando o pedido está pago.
- A área `conta.html` mantém o histórico e não manda o cliente de volta ao checkout ao retornar de um pagamento.
- A página inicial agora aceita um código real no campo “Acompanhe seu pedido”.
- O webhook e a página de pedido podem enviar e-mail de pagamento aprovado pela Resend, de forma idempotente.

## Antes de publicar
1. Execute `supabase/migrations/20261202_order_email_delivery.sql` no Supabase. É uma alteração aditiva que acrescenta apenas `confirmation_email_sent_at` em `public.orders`.
2. Faça upload/substituição dos arquivos deste pacote no repositório mantendo a estrutura de pastas.
3. Faça Redeploy na Vercel.
4. Para e-mails aos clientes, configure `RESEND_API_KEY` e `EMAIL_FROM` seguindo `CONFIGURAR-EMAIL-PEDIDOS.md`. Sem isso, o status e os downloads continuam disponíveis no site, mas o e-mail automático permanece desativado.

## Segurança
- O cliente precisa entrar na mesma conta usada no pagamento para ver detalhes e baixar os arquivos.
- O e-mail aponta para a página segura do pedido; não contém um link permanente de Storage.
- O endpoint de download continua a emitir links temporários apenas após validar titularidade e status pago.
