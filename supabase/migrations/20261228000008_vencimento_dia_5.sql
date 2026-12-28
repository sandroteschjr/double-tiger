-- Mensalidade vence sempre no dia 5, para todos.
alter table public.configuracao alter column dia_vencimento set default 5;
update public.configuracao set dia_vencimento = 5;
update public.perfis set dia_vencimento = null where dia_vencimento is not null;
-- Cobranças em aberto que ainda não venceram acompanham a mudança.
update public.mensalidades set vencimento = competencia + 4 where status = 'aberta' and vencimento >= app.hoje() and competencia + 4 >= app.hoje();
