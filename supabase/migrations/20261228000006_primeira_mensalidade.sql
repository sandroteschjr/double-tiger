-- Quem se cadastra já encontra a mensalidade do mês em atraso, para a aba Pagamento não ficar vazia.
create function app.primeira_mensalidade(p_aluno uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos; cfg public.configuracao; m public.mensalidades; pag uuid; c date := date_trunc('month', app.hoje())::date; venc date; preco int; n int;
begin
  select * into a from public.alunos where id = p_aluno;
  pag := coalesce(a.responsavel_id, a.conta_id);
  if a.id is null or a.status <> 'ativo' or pag is null then return; end if;
  if exists (select 1 from public.mensalidade_itens where aluno_id = a.id) then return; end if; -- só na primeira vez
  select * into cfg from public.configuracao;
  perform pg_advisory_xact_lock(hashtextextended(pag::text, 1)); -- mesma trava de gerar_mensalidades
  select count(*) into n from public.alunos where status = 'ativo' and coalesce(responsavel_id, conta_id) = pag;
  preco := coalesce(a.valor_especial, case when n >= cfg.familia_minimo then cfg.valor_familia else cfg.valor_individual end);
  if preco = 0 then return; end if; -- bolsista
  select * into m from public.mensalidades where pagador_id = pag and competencia = c for update;
  if m.id is null then
    -- Vencimento normal do mês, se já passou; senão, ontem.
    venc := least(c + (coalesce((select dia_vencimento from public.perfis where id = pag), cfg.dia_vencimento) - 1), app.hoje() - 1);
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
revoke execute on function app.primeira_mensalidade(uuid) from public, anon, authenticated;

create or replace function app.ativar_aluno(p_aluno uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos; g int;
begin
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.status = 'pendente', 'Este cadastro não pode ser ativado.');
  perform app.exigir(not app.eh_menor(a.nascimento) or (a.responsavel_id is not null and exists
    (select 1 from public.consentimentos where aluno_id = a.id)), 'Falta a autorização do responsável.');
  update public.pedidos_graduacao set status = 'aprovado', decidido_em = now() where aluno_id = a.id and status = 'pendente'
    returning graduacao_id into g;
  update public.alunos set status = 'ativo', graduacao_id = coalesce(g, graduacao_id), cobranca_desde = coalesce(cobranca_desde, app.hoje()),
    matricula = coalesce(matricula, nextval('public.matricula_seq')) where id = a.id;
  perform app.avisar_gestores('cadastro', 'Novo aluno: ' || a.nome, '', '/painel/alunos/');
  perform app.primeira_mensalidade(a.id);
  perform app.gerar_mensalidades(coalesce(a.responsavel_id, a.conta_id));
end $$;

create or replace function public.meu_contexto() returns jsonb language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); mail text := app.meu_email(); r jsonb;
begin
  perform app.exigir(eu is not null, 'Entre na sua conta.');
  -- Cadastro feito antes por um professor: liga à conta pelo e-mail confirmado.
  if mail is not null and not exists (select 1 from public.alunos where conta_id = eu) then
    update public.alunos set conta_id = eu where lower(login_email) = mail and conta_id is null
      and responsavel_id is distinct from eu;
    if found then
      perform app.primeira_mensalidade((select id from public.alunos where conta_id = eu));
      perform app.gerar_mensalidades(eu);
    end if;
  end if;
  select jsonb_build_object(
    'perfil', jsonb_build_object('id', p.id, 'nome', p.nome, 'email', p.email, 'professor', p.professor, 'gestor', p.gestor,
      'termo_ok', p.termo_versao is not distinct from cfg.termo_versao,
      'tem_cpf', exists (select 1 from public.dados_pagador where conta_id = eu)),
    'alunos', coalesce((select jsonb_agg(app.aluno_json(a.id) order by (a.conta_id = eu) desc nulls last, a.nome)
      from public.alunos a where eu in (a.conta_id, a.responsavel_id) and a.status <> 'inativo'), '[]'),
    'convites', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', a.nome, 'nascimento', a.nascimento))
      from public.convites_responsavel c join public.alunos a on a.id = c.aluno_id
      where c.status = 'pendente' and lower(c.email) = mail), '[]'),
    'avisos_novos', (select count(*) from public.avisos where conta_id = eu and lido_em is null),
    'atualizado_em', now())
  into r from public.perfis p, public.configuracao cfg where p.id = eu;
  return r;
end $$;

-- Notícias: todos os cadastrados veem, inclusive o menor que ainda espera o responsável.
create or replace function app.eh_membro() returns boolean language sql stable security definer set search_path = ''
as $$ select app.eh_professor() or exists (select 1 from public.alunos where status <> 'inativo' and auth.uid() in (conta_id, responsavel_id)) $$;

-- Quem já se cadastrou e ainda não tem nenhuma mensalidade.
select app.primeira_mensalidade(id) from public.alunos where status = 'ativo' order by criado_em;
