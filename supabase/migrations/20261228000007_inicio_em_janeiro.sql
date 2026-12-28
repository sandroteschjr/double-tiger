-- A cobrança dos alunos novos começa em janeiro de 2027: quem entra em dezembro não paga dezembro.
alter table public.configuracao add column primeira_competencia date check (extract(day from primeira_competencia) = 1);
update public.configuracao set primeira_competencia = '2027-01-01';

create or replace function app.primeira_mensalidade(p_aluno uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos; cfg public.configuracao; m public.mensalidades; pag uuid; c date := date_trunc('month', app.hoje())::date; venc date; preco int; n int;
begin
  select * into a from public.alunos where id = p_aluno;
  pag := coalesce(a.responsavel_id, a.conta_id);
  if a.id is null or a.status <> 'ativo' or pag is null then return; end if;
  if exists (select 1 from public.mensalidade_itens where aluno_id = a.id) then return; end if; -- só na primeira vez
  select * into cfg from public.configuracao;
  c := greatest(c, cfg.primeira_competencia); -- greatest ignora valor vazio
  perform pg_advisory_xact_lock(hashtextextended(pag::text, 1)); -- mesma trava de gerar_mensalidades
  select count(*) into n from public.alunos where status = 'ativo' and coalesce(responsavel_id, conta_id) = pag;
  preco := coalesce(a.valor_especial, case when n >= cfg.familia_minimo then cfg.valor_familia else cfg.valor_individual end);
  if preco = 0 then return; end if; -- bolsista
  select * into m from public.mensalidades where pagador_id = pag and competencia = c for update;
  if m.id is null then
    venc := c + (coalesce((select dia_vencimento from public.perfis where id = pag), cfg.dia_vencimento) - 1);
    -- No mês corrente já nasce em atraso; se a cobrança começa num mês futuro, vale o vencimento normal.
    if c <= app.hoje() then venc := least(venc, app.hoje() - 1); end if;
    insert into public.mensalidades (pagador_id, competencia, vencimento, valor) values (pag, c, venc, preco) returning * into m;
    insert into public.mensalidade_itens (mensalidade_id, aluno_id, competencia, valor) values (m.id, a.id, c, preco);
  elsif m.status = 'aberta' and m.desconto = 0 then
    -- Outro aluno da mesma família no mesmo mês: soma na mensalidade aberta e aplica o valor família a todos.
    insert into public.mensalidade_itens (mensalidade_id, aluno_id, competencia, valor) values (m.id, a.id, c, preco);
    update public.mensalidade_itens i set valor = coalesce(x.valor_especial, case when n >= cfg.familia_minimo then cfg.valor_familia else cfg.valor_individual end)
      from public.alunos x where x.id = i.aluno_id and i.mensalidade_id = m.id;
    update public.mensalidades set valor = (select sum(valor) from public.mensalidade_itens where mensalidade_id = m.id) where id = m.id;
    update public.pagamentos set status = 'a_cancelar' where mensalidade_id = m.id and status in ('criando','pendente');
  end if; -- mês já pago ou com voucher: este aluno começa no próximo
end $$;

create or replace function app.ativar_aluno(p_aluno uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos; g int;
begin
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.status = 'pendente', 'Este cadastro não pode ser ativado.');
  perform app.exigir(not app.eh_menor(a.nascimento) or (a.responsavel_id is not null and exists
    (select 1 from public.consentimentos where aluno_id = a.id)), 'Falta a autorização do responsável.');
  update public.pedidos_graduacao set status = 'aprovado', decidido_em = now() where aluno_id = a.id and status = 'pendente'
    returning graduacao_id into g;
  update public.alunos set status = 'ativo', graduacao_id = coalesce(g, graduacao_id), cobranca_desde = coalesce(cobranca_desde, greatest(app.hoje(), (select primeira_competencia from public.configuracao))),
    matricula = coalesce(matricula, nextval('public.matricula_seq')) where id = a.id;
  perform app.avisar_gestores('cadastro', 'Novo aluno: ' || a.nome, '', '/painel/alunos/');
  perform app.primeira_mensalidade(a.id);
  perform app.gerar_mensalidades(coalesce(a.responsavel_id, a.conta_id));
end $$;

-- Cobranças de dezembro já criadas no cadastro, ainda sem pagamento, passam para janeiro.
with alvo as (
  select m.id, p.dia_vencimento from public.mensalidades m join public.perfis p on p.id = m.pagador_id
  where m.status = 'aberta' and m.competencia = '2026-12-01'
    and not exists (select 1 from public.mensalidades j where j.pagador_id = m.pagador_id and j.competencia = '2027-01-01')
    and not exists (select 1 from public.pagamentos g where g.mensalidade_id = m.id and g.status = 'aprovado')
), itens as (
  update public.mensalidade_itens i set competencia = '2027-01-01' from alvo where i.mensalidade_id = alvo.id
)
update public.mensalidades m set competencia = '2027-01-01',
  vencimento = '2027-01-01'::date + (coalesce(alvo.dia_vencimento, (select dia_vencimento from public.configuracao)) - 1)
  from alvo where m.id = alvo.id;
update public.alunos set cobranca_desde = '2027-01-01' where cobranca_desde < '2027-01-01' and status = 'ativo';
