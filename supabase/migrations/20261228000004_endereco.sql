-- Endereço do aluno; telefone e endereço passam a ser obrigatórios no cadastro feito pelo aluno ou responsável.
alter table public.alunos add column endereco text check (endereco is null or length(endereco) between 5 and 200);
-- O termo mudou para citar o endereço: cada pessoa aceita de novo.
alter table public.configuracao alter column termo_versao set default '2026-12-28';
update public.configuracao set termo_versao = '2026-12-28';

create or replace function app.aluno_json(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'matricula', a.matricula, 'nome', a.nome, 'nascimento', a.nascimento, 'inicio', a.inicio,
    'telefone', a.telefone, 'endereco', a.endereco, 'foto_path', a.foto_path, 'status', a.status, 'motivo_recusa', a.motivo_recusa,
    'menor', app.eh_menor(a.nascimento), 'meu', coalesce(a.conta_id = auth.uid(), false),
    'pagador_sou_eu', coalesce(coalesce(a.responsavel_id, a.conta_id) = auth.uid(), false),
    'responsavel_nome', (select nome from public.perfis where id = a.responsavel_id),
    'convite_email', (select email from public.convites_responsavel where aluno_id = a.id and status = 'pendente'),
    'polo_id', a.polo_id, 'polo', (select nome from public.polos where id = a.polo_id),
    'graduacao', (select to_jsonb(g) from public.graduacoes g where g.id = a.graduacao_id),
    'pedido', (select jsonb_build_object('id', q.id, 'graduacao', g.nome, 'criado_em', q.criado_em)
      from public.pedidos_graduacao q join public.graduacoes g on g.id = q.graduacao_id
      where q.aluno_id = a.id and q.status = 'pendente'),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('graduacao', g.nome, 'status', q.status, 'motivo', q.motivo,
        'em', q.decidido_em) order by q.decidido_em desc)
      from public.pedidos_graduacao q join public.graduacoes g on g.id = q.graduacao_id
      where q.aluno_id = a.id and q.status <> 'pendente'), '[]'),
    'situacao', app.situacao(a.id))
  from public.alunos a where a.id = p $$;
create or replace function public.cadastrar_aluno(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); aid uuid; nasc date := (p->>'nascimento')::date; ini date := (p->>'inicio')::date;
  dep boolean := coalesce((p->>'dependente')::boolean, false); menor boolean; velho public.alunos; st text; perfil public.perfis;
begin
  select * into perfil from public.perfis where id = eu;
  perform app.exigir(perfil.termo_versao is not distinct from (select termo_versao from public.configuracao),
    'Aceite o termo de privacidade para continuar.');
  perform app.exigir(nasc between '1900-01-01' and app.hoje() - 365, 'Confira a data de nascimento.');
  perform app.exigir(ini >= nasc and ini <= app.hoje(), 'Confira a data de início.');
  perform app.exigir(exists (select 1 from public.polos where id = (p->>'polo_id')::bigint and ativo), 'Escolha o local de treino.');
  perform app.exigir(exists (select 1 from public.graduacoes where id = (p->>'graduacao_id')::int), 'Escolha a graduação.');
  perform app.exigir(length(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g')) in (10, 11), 'Informe o telefone com DDD.');
  perform app.exigir(length(trim(coalesce(p->>'endereco',''))) between 5 and 200, 'Informe o endereço completo.');
  menor := app.eh_menor(nasc);

  if p->>'id' is not null then       -- corrigir um cadastro recusado
    select * into velho from public.alunos where id = (p->>'id')::uuid and eu in (conta_id, responsavel_id) for update;
    perform app.exigir(velho.id is not null and velho.status = 'recusado', 'Este cadastro não pode ser alterado aqui.');
    dep := velho.responsavel_id is not distinct from eu;
  elsif not dep then
    perform app.exigir(not exists (select 1 from public.alunos where conta_id = eu), 'Você já tem um cadastro de aluno.');
  else
    perform app.exigir((select count(*) from public.alunos where responsavel_id = eu) < 10, 'Limite de alunos por responsável atingido.');
  end if;

  if dep and velho.conta_id is null then
    perform app.exigir(menor, 'Maiores de 18 anos devem criar a própria conta.');
    perform app.exigir((p->>'consentimento')::boolean, 'É preciso autorizar o cadastro do menor.');
  end if;
  st := case when menor and not dep and velho.responsavel_id is null then 'aguardando_responsavel' else 'pendente' end;

  if velho.id is null then
    insert into public.alunos (conta_id, responsavel_id, login_email, nome, nascimento, inicio, telefone, endereco, polo_id, status)
    values (case when not dep then eu end, case when dep then eu end,
      case when dep then nullif(lower(trim(p->>'login_email')), '') end,
      trim(p->>'nome'), nasc, ini, nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), nullif(trim(p->>'endereco'), ''), (p->>'polo_id')::bigint, st)
    returning id into aid;
  else
    aid := velho.id;
    update public.alunos set nome = trim(p->>'nome'), nascimento = nasc, inicio = ini, polo_id = (p->>'polo_id')::bigint,
      telefone = nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), endereco = nullif(trim(p->>'endereco'), ''), status = st, motivo_recusa = null where id = aid;
  end if;
  insert into public.pedidos_graduacao (aluno_id, graduacao_id, origem) values (aid, (p->>'graduacao_id')::int, 'cadastro');
  if dep then
    insert into public.consentimentos (aluno_id, responsavel_id, responsavel_nome, termo_versao)
      values (aid, eu, perfil.nome, perfil.termo_versao);
  elsif st = 'aguardando_responsavel' then
    perform app.exigir(lower(trim(p->>'responsavel_email')) is distinct from lower(perfil.email), 'O e-mail do responsável deve ser diferente do seu.');
    perform app.convidar_responsavel(aid, p->>'responsavel_email');
  end if;
  return aid;
exception when unique_violation then
  raise exception 'Já existe um cadastro com estes dados.' using errcode = 'P0001';
end $$;
create or replace function public.salvar_aluno(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare aid uuid := (p->>'id')::uuid; a public.alunos; nasc date := (p->>'nascimento')::date; grad int := (p->>'graduacao_id')::int;
  mail text := nullif(lower(trim(p->>'login_email')), ''); resp text := nullif(lower(trim(p->>'responsavel_email')), ''); menor boolean; novo text;
begin
  perform app.exigir(app.eh_professor(), 'Acesso restrito a professores.');
  perform app.exigir(nasc between '1900-01-01' and app.hoje() - 365, 'Confira a data de nascimento.');
  perform app.exigir(grad is not null and (p->>'polo_id') is not null, 'Escolha a graduação e o local.');
  menor := app.eh_menor(nasc);
  if aid is null then
    perform app.exigir(not menor or resp is not null, 'Informe o e-mail do responsável.');
    perform app.exigir(menor or mail is not null, 'Informe o e-mail do aluno.');
    perform app.exigir(mail is distinct from resp, 'Use e-mails diferentes para aluno e responsável.');
    insert into public.alunos (nome, nascimento, inicio, telefone, endereco, polo_id, graduacao_id, login_email, status, pre_aprovado, cobranca_desde, matricula)
    values (trim(p->>'nome'), nasc, (p->>'inicio')::date, nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), nullif(trim(p->>'endereco'), ''),
      (p->>'polo_id')::bigint, grad, mail, case when menor then 'aguardando_responsavel' else 'ativo' end, true, app.hoje(), nextval('public.matricula_seq'))
    returning id into aid;
    insert into public.pedidos_graduacao (aluno_id, graduacao_id, origem, status, decidido_por, decidido_em)
      values (aid, grad, 'professor', 'aprovado', auth.uid(), now());
    if menor then perform app.convidar_responsavel(aid, resp);
    else insert into public.fila_emails (para, assunto, corpo) values (mail, 'Seu cadastro na Double Tiger',
      E'Seu professor cadastrou você no aplicativo da Double Tiger.\n\nEntre usando este mesmo e-mail para ver sua carteirinha e suas mensalidades.');
    end if;
    perform app.auditar('cadastrou aluno', trim(p->>'nome'), jsonb_build_object('aluno', aid));
  else
    select * into a from public.alunos where id = aid for update;
    perform app.exigir(a.id is not null, 'Aluno não encontrado.');
    novo := coalesce(p->>'status', a.status);
    perform app.exigir(novo = a.status or (a.status in ('ativo','inativo') and novo in ('ativo','inativo')), 'Use a tela de aprovações.');
    perform app.exigir(novo <> 'ativo' or not menor or a.responsavel_id is not null, 'Aluno menor de idade precisa de responsável.');
    update public.alunos set nome = trim(p->>'nome'), nascimento = nasc, inicio = (p->>'inicio')::date,
      telefone = nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), endereco = nullif(trim(p->>'endereco'), ''), polo_id = (p->>'polo_id')::bigint,
      status = novo, cobranca_desde = case when a.status = 'inativo' and novo = 'ativo' then app.hoje() else cobranca_desde end,
      login_email = case when conta_id is null then mail else login_email end where id = aid;
    if grad is distinct from a.graduacao_id and a.status in ('ativo','inativo') then
      update public.alunos set graduacao_id = grad where id = aid;
      insert into public.pedidos_graduacao (aluno_id, graduacao_id, origem, status, decidido_por, decidido_em)
        values (aid, grad, 'professor', 'aprovado', auth.uid(), now());
    end if;
    perform app.auditar('editou aluno', trim(p->>'nome'), jsonb_build_object('aluno', aid, 'status', novo));
  end if;
  return aid;
exception when unique_violation then
  raise exception 'Já existe um aluno com este e-mail.' using errcode = 'P0001';
end $$;
create or replace function public.excluir_dados_aluno(p_aluno uuid) returns text language plpgsql security definer set search_path = '' as $$
declare a public.alunos;
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem excluir dados.');
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.id is not null, 'Aluno não encontrado.');
  update public.alunos set nome = 'Aluno removido', nascimento = null, inicio = null, telefone = null, endereco = null, foto_path = null, login_email = null,
    conta_id = null, responsavel_id = null, status = 'inativo', motivo_recusa = null where id = a.id;
  delete from public.convites_responsavel where aluno_id = a.id;
  delete from public.pedidos_graduacao where aluno_id = a.id;
  update public.auditoria set alvo = 'Aluno removido' where dados->>'aluno' = a.id::text;
  perform app.auditar('excluiu dados de aluno', a.id::text);
  return a.foto_path;
end $$;
drop function public.editar_aluno(uuid,text,text,text);
create function public.editar_aluno(p_id uuid, p_nome text, p_telefone text, p_foto text, p_endereco text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(exists (select 1 from public.alunos where id = p_id and auth.uid() in (conta_id, responsavel_id)), 'Aluno não encontrado.');
  perform app.exigir(p_foto is null or app.aluno_da_foto(p_foto) = p_id, 'Foto inválida.');
  perform app.exigir(nullif(trim(p_endereco), '') is null or length(trim(p_endereco)) between 5 and 200, 'Informe o endereço completo.');
  update public.alunos set nome = trim(p_nome), endereco = coalesce(nullif(trim(p_endereco), ''), endereco), foto_path = p_foto,
    telefone = nullif(regexp_replace(coalesce(p_telefone,''), '\D', '', 'g'), '') where id = p_id;
end $$;
revoke execute on function public.editar_aluno(uuid,text,text,text,text) from public, anon;
grant execute on function public.editar_aluno(uuid,text,text,text,text) to authenticated, service_role;
