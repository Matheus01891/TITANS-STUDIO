# E-mails automáticos de pedidos — TITANS STUDIO

A loja já tem o envio preparado no servidor usando a API da Resend. O e-mail só é enviado quando o Mercado Pago confirma o pagamento; o webhook continua sendo a fonte oficial do status.

## 1. Ativar o remetente

1. Crie uma conta em https://resend.com/.
2. Em **Domains**, adicione um domínio que você controla e conclua a verificação DNS indicada pela Resend.
3. Em **API Keys**, crie uma chave com permissão de envio e copie-a.

A Resend permite testes iniciais com `onboarding@resend.dev`, mas esse remetente de teste só pode enviar para o endereço da própria conta Resend. Para enviar aos clientes, é necessário verificar um domínio e usar um remetente desse domínio.

## 2. Variáveis na Vercel

Em **Vercel → TITANS STUDIO → Settings → Environment Variables**, adicione estas variáveis no ambiente **Production** (e Preview somente se quiser testar e-mails em deploys de Preview):

- `RESEND_API_KEY`: a chave privada criada na Resend.
- `EMAIL_FROM`: por exemplo, `TITANS STUDIO <pedidos@seudominio.com.br>` — use o mesmo domínio verificado na Resend.
- `PUBLIC_SITE_URL`: `https://titans-studio.vercel.app`.

Não coloque a chave em arquivos HTML, GitHub ou variáveis com prefixo `NEXT_PUBLIC_`.

## 3. Banco de dados

Execute uma vez no Supabase SQL Editor o arquivo `supabase/migrations/20261202_order_email_delivery.sql`.

O arquivo só adiciona a coluna `confirmation_email_sent_at`; não apaga produtos, pedidos ou arquivos.

## 4. Publicar

Depois de salvar as variáveis e executar a migration, faça um novo **Redeploy** na Vercel. O primeiro pedido pago depois da configuração enviará um e-mail. Pedidos pagos antigos também podem disparar o e-mail quando a página de acompanhamento for aberta, desde que ainda não tenham o marcador de e-mail enviado.

O botão do e-mail leva à página segura do pedido. O cliente entra na conta para baixar; os links diretos de armazenamento continuam temporários e não são enviados como URLs permanentes por e-mail.
