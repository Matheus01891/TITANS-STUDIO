-- Titans Studio: garante a coluna `framework` na tabela de pedidos.
-- Rode no SQL Editor do Supabase SOMENTE se a coluna ainda não existir
-- (as páginas conta.html, pedido.html e admin.html já leem orders.framework).
-- Idempotente: rodar de novo não causa erro nem duplicidade.
alter table public.orders add column if not exists framework text;
