-- Double Tiger: regras de negócio.

create function app.exigir(ok boolean, mensagem text) returns void language plpgsql set search_path = ''
as $$ begin if ok is not true then raise exception '%', mensagem using errcode = 'P0001'; end if; end $$;

create function app.auditar(acao text, alvo text, dados jsonb default null) returns void
language sql security definer set search_path = ''
as $$ insert into public.auditoria (autor_id, acao, alvo, dados) values (auth.uid(), acao, alvo, dados) $$;

create function app.avisar(conta uuid, tipo text, titulo text, texto text, link text, mens uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if conta is null then return false; end if;
  insert into public.avisos (conta_id, tipo, titulo, texto, link, mensalidade_id)
  values (conta, tipo, titulo, texto, link, mens) on conflict do nothing;
  return found;
end $$;

create function app.avisar_gestores(tipo text, titulo text, texto text, link text) returns void
language sql security definer set search_path = ''
as $$ insert into public.avisos (conta_id, tipo, titulo, texto, link)
      select id, tipo, titulo, texto, link from public.perfis where gestor $$;

create function app.reais(c int) returns text language sql immutable set search_path = ''
as $$ select 'R$ ' || replace(to_char(c / 100.0, 'FM999990.00'), '.', ',') $$;

create function app.eh_menor(n date) returns boolean language sql stable set search_path = ''
as $$ select n > (app.hoje() - interval '18 years')::date $$;

create function app.meu_email() returns text language sql stable security definer set search_path = ''
as $$ select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null $$;

create function app.situacao(p uuid) returns text language sql stable security definer set search_path = '' as $$
  select case
    when a.status <> 'ativo' then null
    when exists (select 1 from public.mensalidade_itens i join public.mensalidades m on m.id = i.mensalidade_id
      where i.aluno_id = a.id and m.status = 'aberta' and m.vencimento < app.hoje()) then 'em_atraso'
    when exists (select 1 from public.mensalidade_itens i join public.mensalidades m on m.id = i.mensalidade_id
      where i.aluno_id = a.id and m.status = 'contestada') then 'em_analise'
    else 'em_dia' end
  from public.alunos a where a.id = p $$;

-- ---------- conta nova ----------
create function app.nova_conta() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, email)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'nome', new.raw_user_meta_data->>'full_name', ''), 120), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create trigger ao_criar_conta after insert or update of email on auth.users
  for each row execute function app.nova_conta();

-- Uso único na instalação, pelo editor SQL do Supabase: select public.tornar_gestor('email');
create function public.tornar_gestor(p_email text) returns text language plpgsql security definer set search_path = '' as $$
begin
  update public.perfis set professor = true, gestor = true where lower(email) = lower(trim(p_email));
  if not found then return 'Conta não encontrada. Entre no app uma vez com este e-mail e tente de novo.'; end if;
  return 'Pronto. ' || p_email || ' agora é gestor.';
end $$;

create function public.aceitar_termo(p_nome text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(length(trim(p_nome)) between 3 and 120, 'Informe seu nome completo.');
  update public.perfis set nome = trim(p_nome), termo_aceito_em = now(),
    termo_versao = (select termo_versao from public.configuracao) where id = auth.uid();
end $$;

-- ---------- mensalidades ----------
create function app.gerar_mensalidades(p_pagador uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare cfg public.configuracao; r record; c date; venc date; n int; total int; mid uuid; feitas int := 0;
begin
  select * into cfg from public.configuracao;
  for r in
    select p.id, coalesce(p.dia_vencimento, cfg.dia_vencimento) as dia
    from public.perfis p
    where (p_pagador is null or p.id = p_pagador)
      and exists (select 1 from public.alunos a where a.status = 'ativo' and coalesce(a.responsavel_id, a.conta_id) = p.id)
  loop
    -- Trava por pagador: duas execuções simultâneas não geram em dobro.
    perform pg_advisory_xact_lock(hashtextextended(r.id::text, 1));
    for c in select generate_series(date_trunc('month', app.hoje()) - interval '1 month',
                                    date_trunc('month', app.hoje()) + interval '1 month', interval '1 month')::date loop
      venc := c + (r.dia - 1);
      continue when venc > app.hoje() + 10;
      continue when exists (select 1 from public.mensalidades where pagador_id = r.id and competencia = c);
      create temp table if not exists _itens (aluno_id uuid, especial int) on commit drop;
      truncate pg_temp._itens;
      insert into pg_temp._itens select a.id, a.valor_especial from public.alunos a
        where a.status = 'ativo' and coalesce(a.responsavel_id, a.conta_id) = r.id and a.cobranca_desde <= venc
          and not exists (select 1 from public.mensalidade_itens i where i.aluno_id = a.id and i.competencia = c);
      select count(*) into n from public.alunos a
        where a.status = 'ativo' and coalesce(a.responsavel_id, a.conta_id) = r.id and a.cobranca_desde <= venc;
      select sum(coalesce(especial, case when n >= cfg.familia_minimo then cfg.valor_familia else cfg.valor_individual end))
        into total from pg_temp._itens;
      continue when coalesce(total, 0) = 0;  -- sem alunos a cobrar, ou só bolsistas
      insert into public.mensalidades (pagador_id, competencia, vencimento, valor)
        values (r.id, c, venc, total) returning id into mid;
      insert into public.mensalidade_itens (mensalidade_id, aluno_id, competencia, valor)
        select mid, aluno_id, c, coalesce(especial, case when n >= cfg.familia_minimo then cfg.valor_familia else cfg.valor_individual end)
        from pg_temp._itens;
      feitas := feitas + 1;
    end loop;
  end loop;
  return feitas;
end $$;

create function app.criar_lembretes() returns int language plpgsql security definer set search_path = '' as $$
declare m record; d int; t text; tit text; txt text; feitos int := 0;
begin
  for m in select x.*, p.email, p.nome from public.mensalidades x join public.perfis p on p.id = x.pagador_id
           where x.status = 'aberta' and x.vencimento between app.hoje() - 20 and app.hoje() + 3 loop
    d := app.hoje() - m.vencimento;
    -- Janelas, e não dias exatos: se a rotina falhar um dia, o lembrete ainda sai uma única vez.
    if d between -3 and -1 then t := 'antes'; tit := 'Sua mensalidade vence em ' || to_char(m.vencimento, 'DD/MM');
    elsif d = 0 then t := 'no_dia'; tit := 'Sua mensalidade vence hoje';
    elsif d between 3 and 9 then t := 'atraso_3'; tit := 'Sua mensalidade está em atraso';
    elsif d >= 10 then t := 'atraso_10'; tit := 'Sua mensalidade continua em atraso';
    else continue; end if;
    txt := 'Valor: ' || app.reais(m.valor) || '. Vencimento: ' || to_char(m.vencimento, 'DD/MM/YYYY') || '. Pague com Pix pelo aplicativo.';
    if app.avisar(m.pagador_id, t, tit, txt, '/pagamento/', m.id) then
      insert into public.fila_emails (para, assunto, corpo, mensalidade_id)
        values (m.email, tit, 'Olá, ' || coalesce(nullif(split_part(m.nome, ' ', 1), ''), 'tudo bem') || E'!\n\n' || txt, m.id);
      feitos := feitos + 1;
    end if;
  end loop;
  return feitos;
end $$;

create function public.rotina_diaria() returns jsonb language plpgsql security definer set search_path = '' as $$
declare g int; l int;
begin
  g := app.gerar_mensalidades(); l := app.criar_lembretes();
  return jsonb_build_object('mensalidades', g, 'lembretes', l);
end $$;

-- ---------- contexto do usuário ----------
create function app.aluno_json(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', a.id, 'matricula', a.matricula, 'nome', a.nome, 'nascimento', a.nascimento, 'inicio', a.inicio,
    'telefone', a.telefone, 'foto_path', a.foto_path, 'status', a.status, 'motivo_recusa', a.motivo_recusa,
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

create function public.meu_contexto() returns jsonb language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); mail text := app.meu_email(); r jsonb;
begin
  perform app.exigir(eu is not null, 'Entre na sua conta.');
  -- Cadastro feito antes por um professor: liga à conta pelo e-mail confirmado.
  if mail is not null and not exists (select 1 from public.alunos where conta_id = eu) then
    update public.alunos set conta_id = eu where lower(login_email) = mail and conta_id is null
      and responsavel_id is distinct from eu;
    if found then perform app.gerar_mensalidades(eu); end if;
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

-- ---------- cadastro ----------
create function app.convidar_responsavel(p_aluno uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); n text;
begin
  perform app.exigir(e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$', 'Informe um e-mail válido do responsável.');
  perform app.exigir((select count(*) from public.convites_responsavel where aluno_id = p_aluno) < 4,
    'Limite de convites atingido. Fale com seu professor.');
  update public.convites_responsavel set status = 'cancelado' where aluno_id = p_aluno and status = 'pendente';
  insert into public.convites_responsavel (aluno_id, email) values (p_aluno, e);
  select nome into n from public.alunos where id = p_aluno;
  insert into public.fila_emails (para, assunto, corpo) values (e, 'Autorização para treinar na Double Tiger',
    n || E' informou você como responsável no aplicativo da Double Tiger.\n\nPara autorizar, crie sua conta ou entre no aplicativo usando este mesmo e-mail. Se você não conhece esta pessoa, ignore esta mensagem.');
end $$;

create function public.cadastrar_aluno(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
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
    insert into public.alunos (conta_id, responsavel_id, login_email, nome, nascimento, inicio, telefone, polo_id, status)
    values (case when not dep then eu end, case when dep then eu end,
      case when dep then nullif(lower(trim(p->>'login_email')), '') end,
      trim(p->>'nome'), nasc, ini, nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), (p->>'polo_id')::bigint, st)
    returning id into aid;
  else
    aid := velho.id;
    update public.alunos set nome = trim(p->>'nome'), nascimento = nasc, inicio = ini, polo_id = (p->>'polo_id')::bigint,
      telefone = nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), status = st, motivo_recusa = null where id = aid;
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

create function public.trocar_convite(p_aluno uuid, p_email text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(exists (select 1 from public.alunos where id = p_aluno and status = 'aguardando_responsavel'
    and (conta_id = auth.uid() or app.eh_professor())), 'Convite indisponível.');
  perform app.exigir(lower(trim(p_email)) is distinct from
    (select lower(q.email) from public.alunos a join public.perfis q on q.id = a.conta_id where a.id = p_aluno),
    'O e-mail do responsável deve ser diferente do e-mail do aluno.');
  perform app.convidar_responsavel(p_aluno, p_email);
end $$;

create function public.responder_convite(p_convite uuid, p_aceito boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c public.convites_responsavel; a public.alunos; perfil public.perfis;
begin
  select * into c from public.convites_responsavel where id = p_convite for update;
  perform app.exigir(c.status = 'pendente' and lower(c.email) = app.meu_email(), 'Convite não encontrado.');
  if not p_aceito then
    update public.convites_responsavel set status = 'recusado' where id = c.id;
    return;
  end if;
  select * into perfil from public.perfis where id = auth.uid();
  perform app.exigir(perfil.termo_versao is not distinct from (select termo_versao from public.configuracao), 'Aceite o termo de privacidade para continuar.');
  select * into a from public.alunos where id = c.aluno_id for update;
  perform app.exigir(a.status = 'aguardando_responsavel' and a.conta_id is distinct from auth.uid(), 'Convite indisponível.');
  perform app.exigir(not exists (select 1 from public.alunos where conta_id = auth.uid() and app.eh_menor(nascimento)),
    'O responsável precisa ser maior de idade.');
  update public.convites_responsavel set status = 'aceito' where id = c.id;
  insert into public.consentimentos (aluno_id, responsavel_id, responsavel_nome, termo_versao)
    values (a.id, auth.uid(), perfil.nome, perfil.termo_versao);
  update public.alunos set responsavel_id = auth.uid(), status = case when pre_aprovado then 'ativo' else 'pendente' end where id = a.id;
  perform app.avisar(a.conta_id, 'responsavel', 'Seu responsável autorizou o cadastro', '', '/');
  if a.pre_aprovado then perform app.gerar_mensalidades(auth.uid()); end if;
end $$;

create function public.editar_aluno(p_id uuid, p_nome text, p_telefone text, p_foto text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(exists (select 1 from public.alunos where id = p_id and auth.uid() in (conta_id, responsavel_id)), 'Aluno não encontrado.');
  perform app.exigir(p_foto is null or app.aluno_da_foto(p_foto) = p_id, 'Foto inválida.');
  update public.alunos set nome = trim(p_nome), foto_path = p_foto,
    telefone = nullif(regexp_replace(coalesce(p_telefone,''), '\D', '', 'g'), '') where id = p_id;
end $$;

create function public.pedir_graduacao(p_aluno uuid, p_graduacao int) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos;
begin
  select * into a from public.alunos where id = p_aluno and auth.uid() in (conta_id, responsavel_id);
  perform app.exigir(a.status = 'ativo', 'Seu cadastro ainda não está ativo.');
  perform app.exigir(p_graduacao > a.graduacao_id, 'Escolha uma graduação acima da atual.');
  perform app.exigir(not exists (select 1 from public.pedidos_graduacao where aluno_id = p_aluno and status = 'pendente'), 'Já existe um pedido aguardando aprovação.');
  insert into public.pedidos_graduacao (aluno_id, graduacao_id) values (p_aluno, p_graduacao);
end $$;

create function public.salvar_cpf(p_cpf text) returns void language plpgsql security definer set search_path = '' as $$
declare c text := regexp_replace(p_cpf, '\D', '', 'g'); s int; i int; k int;
begin
  perform app.exigir(length(c) = 11 and c !~ '^(\d)\1{10}$', 'CPF inválido.');
  for k in 9..10 loop
    s := 0;
    for i in 1..k loop s := s + substr(c, i, 1)::int * (k + 2 - i); end loop;
    perform app.exigir(substr(c, k + 1, 1)::int = (s * 10 % 11) % 10, 'CPF inválido.');
  end loop;
  insert into public.dados_pagador values (auth.uid(), c) on conflict (conta_id) do update set cpf = excluded.cpf;
end $$;

create function public.ler_avisos() returns void language sql security definer set search_path = ''
as $$ update public.avisos set lido_em = now() where conta_id = auth.uid() and lido_em is null $$;

create function public.pedir_privacidade(p_texto text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(auth.uid() is not null and (select count(*) from public.pedidos_privacidade
    where conta_id = auth.uid() and resolvido_em is null) < 3, 'Você já tem pedidos em análise.');
  insert into public.pedidos_privacidade (conta_id, texto) values (auth.uid(), left(p_texto, 1000));
  perform app.avisar_gestores('privacidade', 'Novo pedido sobre dados pessoais', left(p_texto, 200), '/painel/ajustes/');
end $$;

-- Locais com horários. O telefone só sai quando o instrutor autorizou.
create function public.listar_treinos() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'cidade', p.cidade, 'endereco', p.endereco, 'mapa_url', p.mapa_url,
    'aulas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'dias', a.dias, 'inicio', to_char(a.inicio,'HH24:MI'), 'fim', to_char(a.fim,'HH24:MI'),
        'turma', a.turma, 'professor', i.nome, 'telefone', case when i.mostrar_telefone then i.telefone end) order by a.dias, a.inicio)
      from public.aulas a left join public.instrutores i on i.id = a.instrutor_id where a.polo_id = p.id), '[]')) order by p.ordem, p.id), '[]')
  from public.polos p where p.ativo $$;

-- ---------- professor ----------
create function public.painel_alunos() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir(app.eh_professor(), 'Acesso restrito a professores.');
  return coalesce((select jsonb_agg(app.aluno_json(a.id) || jsonb_build_object(
      'login_email', coalesce(c.email, a.login_email), 'entrou', a.conta_id is not null or a.responsavel_id is not null,
      'responsavel_id', a.responsavel_id, 'responsavel_email', r.email,
      'pagador_id', coalesce(a.responsavel_id, a.conta_id), 'dia_vencimento', coalesce(r.dia_vencimento, c.dia_vencimento),
      'valor_especial', a.valor_especial, 'cobranca_desde', a.cobranca_desde,
      'pedido_graduacao_id', (select graduacao_id from public.pedidos_graduacao where aluno_id = a.id and status = 'pendente')) order by a.nome)
    from public.alunos a left join public.perfis c on c.id = a.conta_id left join public.perfis r on r.id = a.responsavel_id), '[]');
end $$;

create function public.decidir_cadastro(p_aluno uuid, p_aprovar boolean, p_graduacao int, p_polo bigint, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos;
begin
  perform app.exigir(app.eh_professor(), 'Acesso restrito a professores.');
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.status = 'pendente', 'Este cadastro já foi decidido ou aguarda o responsável.');
  if p_aprovar then
    perform app.exigir(not app.eh_menor(a.nascimento) or (a.responsavel_id is not null and exists
      (select 1 from public.consentimentos where aluno_id = a.id)), 'Falta a autorização do responsável.');
    update public.alunos set status = 'ativo', graduacao_id = p_graduacao, polo_id = p_polo, cobranca_desde = app.hoje(),
      matricula = coalesce(matricula, nextval('public.matricula_seq')) where id = a.id;
  else
    perform app.exigir(length(trim(coalesce(p_motivo,''))) > 0, 'Informe o motivo da recusa.');
    update public.alunos set status = 'recusado', motivo_recusa = trim(p_motivo) where id = a.id;
  end if;
  update public.pedidos_graduacao set status = case when p_aprovar then 'aprovado' else 'recusado' end,
    graduacao_id = case when p_aprovar then p_graduacao else graduacao_id end,
    motivo = p_motivo, decidido_por = auth.uid(), decidido_em = now() where aluno_id = a.id and status = 'pendente';
  perform app.avisar(x, 'cadastro', case when p_aprovar then 'Cadastro aprovado: ' else 'Cadastro recusado: ' end || a.nome, coalesce(p_motivo,''), '/')
    from unnest(array[a.conta_id, a.responsavel_id]) x;
  perform app.auditar(case when p_aprovar then 'aprovou cadastro' else 'recusou cadastro' end, a.nome, jsonb_build_object('aluno', a.id));
  if p_aprovar then perform app.gerar_mensalidades(coalesce(a.responsavel_id, a.conta_id)); end if;
end $$;

create function public.decidir_graduacao(p_pedido bigint, p_aprovar boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.pedidos_graduacao; a public.alunos; g text;
begin
  perform app.exigir(app.eh_professor(), 'Acesso restrito a professores.');
  select * into q from public.pedidos_graduacao where id = p_pedido for update;
  select * into a from public.alunos where id = q.aluno_id for update;
  perform app.exigir(q.status = 'pendente' and q.origem = 'pedido' and a.status = 'ativo', 'Este pedido não está mais pendente.');
  perform app.exigir(p_aprovar or length(trim(coalesce(p_motivo,''))) > 0, 'Informe o motivo da recusa.');
  update public.pedidos_graduacao set status = case when p_aprovar then 'aprovado' else 'recusado' end, motivo = p_motivo,
    decidido_por = auth.uid(), decidido_em = now() where id = q.id;
  if p_aprovar then update public.alunos set graduacao_id = q.graduacao_id where id = a.id; end if;
  select nome into g from public.graduacoes where id = q.graduacao_id;
  perform app.avisar(x, 'graduacao', case when p_aprovar then 'Graduação aprovada: ' else 'Pedido recusado: ' end || g, coalesce(p_motivo, a.nome), '/')
    from unnest(array[a.conta_id, a.responsavel_id]) x;
  perform app.auditar(case when p_aprovar then 'aprovou graduação' else 'recusou graduação' end, a.nome, jsonb_build_object('aluno', a.id, 'graduacao', g));
end $$;

-- Cadastro e edição pelo professor.
create function public.salvar_aluno(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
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
    insert into public.alunos (nome, nascimento, inicio, telefone, polo_id, graduacao_id, login_email, status, pre_aprovado, cobranca_desde, matricula)
    values (trim(p->>'nome'), nasc, (p->>'inicio')::date, nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''),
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
      telefone = nullif(regexp_replace(coalesce(p->>'telefone',''), '\D', '', 'g'), ''), polo_id = (p->>'polo_id')::bigint,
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

create function public.painel_pagamentos(p_mes date, p_polo bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ini timestamptz := date_trunc('month', p_mes)::timestamp at time zone 'America/Sao_Paulo';
  fim timestamptz := (date_trunc('month', p_mes) + interval '1 month')::timestamp at time zone 'America/Sao_Paulo';
begin
  perform app.exigir(app.eh_professor(), 'Acesso restrito a professores.');
  return jsonb_build_object(
    'recebido', (select jsonb_build_object('pix', coalesce(sum(i.valor) filter (where m.forma = 'pix'), 0),
        'dinheiro', coalesce(sum(i.valor) filter (where m.forma = 'dinheiro'), 0))
      from public.mensalidades m join public.mensalidade_itens i on i.mensalidade_id = m.id join public.alunos a on a.id = i.aluno_id
      where m.status = 'paga' and m.paga_em >= ini and m.paga_em < fim and (p_polo is null or a.polo_id = p_polo)),
    'mensalidades', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'pagador', p.nome, 'pagador_email', p.email, 'competencia', m.competencia,
        'vencimento', m.vencimento, 'valor', m.valor, 'status', m.status, 'atrasada', m.status = 'aberta' and m.vencimento < app.hoje(),
        'forma', m.forma, 'paga_em', m.paga_em, 'observacao', m.observacao,
        'alunos', (select jsonb_agg(a.nome order by a.nome) from public.mensalidade_itens i join public.alunos a on a.id = i.aluno_id where i.mensalidade_id = m.id),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'status', g.status, 'valor', g.valor, 'conferir', g.conferir, 'pago_em', g.pago_em,
          'atual', g.id = m.pagamento_id) order by g.criado_em)
          from public.pagamentos g where g.mensalidade_id = m.id and g.status in ('aprovado','devolvido','contestado')), '[]')) order by m.vencimento desc, p.nome)
      from public.mensalidades m join public.perfis p on p.id = m.pagador_id
      where (m.competencia = date_trunc('month', p_mes)::date
          or (m.status in ('aberta','contestada','estornada') and m.competencia < date_trunc('month', p_mes)::date)
          or exists (select 1 from public.pagamentos g where g.mensalidade_id = m.id and g.conferir is not null))
        and (p_polo is null or exists (select 1 from public.mensalidade_itens i join public.alunos a on a.id = i.aluno_id
          where i.mensalidade_id = m.id and a.polo_id = p_polo))), '[]'));
end $$;

-- ---------- gestor ----------
create function public.salvar_configuracao(p_individual int, p_familia int, p_minimo int, p_dia int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem mudar valores.');
  update public.configuracao set valor_individual = p_individual, valor_familia = p_familia, familia_minimo = p_minimo, dia_vencimento = p_dia;
  perform app.auditar('mudou valores', 'configuração', jsonb_build_object('individual', p_individual, 'familia', p_familia, 'minimo', p_minimo, 'dia', p_dia));
end $$;

create function public.definir_cobranca(p_aluno uuid, p_valor int, p_dia int, p_pagador_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.alunos; pag uuid; mail text := nullif(lower(trim(p_pagador_email)), '');
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem mudar cobranças.');
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.id is not null, 'Aluno não encontrado.');
  if mail is null then
    perform app.exigir(not app.eh_menor(a.nascimento) or a.responsavel_id is null, 'Aluno menor de idade precisa de responsável.');
    if not app.eh_menor(a.nascimento) then update public.alunos set responsavel_id = null where id = a.id; end if;
  else
    select id into pag from public.perfis where lower(email) = mail;
    perform app.exigir(pag is not null, 'O pagador precisa criar a conta no aplicativo primeiro.');
    if pag is distinct from coalesce(a.responsavel_id, a.conta_id) then
      -- Trocar o responsável de um menor exige novo consentimento da pessoa.
      perform app.exigir(not app.eh_menor(a.nascimento), 'Para menores, o novo responsável deve aceitar um convite.');
      update public.alunos set responsavel_id = case when pag = a.conta_id then null else pag end where id = a.id;
    end if;
  end if;
  update public.alunos set valor_especial = p_valor where id = a.id;
  update public.perfis set dia_vencimento = p_dia where id = (select coalesce(responsavel_id, conta_id) from public.alunos where id = a.id);
  perform app.auditar('mudou cobrança', a.nome, jsonb_build_object('aluno', a.id, 'valor', p_valor, 'dia', p_dia, 'pagador', mail));
end $$;

create function public.definir_acesso(p_email text, p_professor boolean, p_gestor boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare alvo uuid;
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem liberar acessos.');
  select id into alvo from public.perfis where lower(email) = lower(trim(p_email));
  perform app.exigir(alvo is not null, 'Esta pessoa precisa criar a conta no aplicativo primeiro.');
  perform app.exigir(p_gestor or exists (select 1 from public.perfis where gestor and id <> alvo), 'É preciso manter ao menos um gestor.');
  update public.perfis set professor = p_professor or p_gestor, gestor = p_gestor where id = alvo;
  perform app.auditar('mudou acesso', p_email, jsonb_build_object('professor', p_professor, 'gestor', p_gestor));
end $$;

-- acao: dinheiro | cancelar | reabrir | valor
create function public.gerir_mensalidade(p_id uuid, p_acao text, p_obs text default null, p_valor int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mensalidades; soma int; dif int;
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem alterar mensalidades.');
  select * into m from public.mensalidades where id = p_id for update;
  perform app.exigir(m.id is not null, 'Mensalidade não encontrada.');
  if p_acao = 'dinheiro' then
    perform app.exigir(m.status = 'aberta', 'Esta mensalidade não está em aberto.');
    update public.mensalidades set status = 'paga', forma = 'dinheiro', paga_em = now(), baixa_por = auth.uid(), observacao = p_obs where id = m.id;
    perform app.avisar(m.pagador_id, 'pago', 'Pagamento registrado', app.reais(m.valor) || ' em dinheiro.', '/pagamento/', m.id);
  elsif p_acao = 'cancelar' then
    perform app.exigir(m.status in ('aberta','estornada'), 'Só é possível cancelar mensalidade em aberto ou estornada.');
    perform app.exigir(length(trim(coalesce(p_obs,''))) > 0, 'Informe o motivo.');
    update public.mensalidades set status = 'cancelada', observacao = p_obs where id = m.id;
  elsif p_acao = 'reabrir' then
    perform app.exigir(m.status in ('cancelada','estornada') or (m.status = 'paga' and m.forma = 'dinheiro'), 'Esta mensalidade não pode ser reaberta.');
    update public.mensalidades set status = 'aberta', forma = null, paga_em = null, baixa_por = null, pagamento_id = null, observacao = p_obs where id = m.id;
  elsif p_acao = 'valor' then
    perform app.exigir(m.status = 'aberta' and p_valor > 0, 'Informe um valor para uma mensalidade em aberto.');
    update public.mensalidades set valor = p_valor, observacao = p_obs where id = m.id;
    update public.mensalidade_itens set valor = floor(valor::numeric * p_valor / m.valor) where mensalidade_id = m.id;
    select sum(valor) into soma from public.mensalidade_itens where mensalidade_id = m.id;
    dif := p_valor - soma;
    update public.mensalidade_itens set valor = valor + dif where mensalidade_id = m.id
      and aluno_id = (select aluno_id from public.mensalidade_itens where mensalidade_id = m.id order by valor desc, aluno_id limit 1);
  else raise exception 'Ação desconhecida.' using errcode = 'P0001'; end if;
  -- Qualquer Pix ainda vivo deixa de valer.
  update public.pagamentos set status = 'a_cancelar' where mensalidade_id = m.id and status in ('criando','pendente');
  perform app.auditar(p_acao || ' mensalidade', m.id::text, jsonb_build_object('antes', m.status, 'valor', coalesce(p_valor, m.valor), 'obs', p_obs));
end $$;

create function public.resolver_conferencia(p_pagamento uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem resolver.');
  update public.pagamentos set conferir = null where id = p_pagamento;
  perform app.auditar('resolveu conferência', p_pagamento::text);
end $$;

-- LGPD: remove dados pessoais e mantém só o registro financeiro. Devolve a foto a apagar.
create function public.excluir_dados_aluno(p_aluno uuid) returns text language plpgsql security definer set search_path = '' as $$
declare a public.alunos;
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem excluir dados.');
  select * into a from public.alunos where id = p_aluno for update;
  perform app.exigir(a.id is not null, 'Aluno não encontrado.');
  update public.alunos set nome = 'Aluno removido', nascimento = null, inicio = null, telefone = null, foto_path = null, login_email = null,
    conta_id = null, responsavel_id = null, status = 'inativo', motivo_recusa = null where id = a.id;
  delete from public.convites_responsavel where aluno_id = a.id;
  delete from public.pedidos_graduacao where aluno_id = a.id;
  update public.auditoria set alvo = 'Aluno removido' where dados->>'aluno' = a.id::text;
  perform app.auditar('excluiu dados de aluno', a.id::text);
  return a.foto_path;
end $$;

create function public.resolver_privacidade(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem resolver.');
  update public.pedidos_privacidade set resolvido_em = now() where id = p_id;
end $$;

-- ---------- somente servidor (funções de pagamento) ----------
create function public.reservar_pix(p_mensalidade uuid, p_conta uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.mensalidades; g public.pagamentos; doc text;
begin
  select * into m from public.mensalidades where id = p_mensalidade and pagador_id = p_conta for update;
  perform app.exigir(m.id is not null, 'Mensalidade não encontrada.');
  perform app.exigir(m.status = 'aberta', 'Esta mensalidade não está em aberto.');
  select cpf into doc from public.dados_pagador where conta_id = p_conta;
  perform app.exigir(doc is not null, 'Informe o CPF do pagador.');
  update public.pagamentos set status = 'expirado' where mensalidade_id = m.id and status in ('criando','pendente') and expira_em < now() + interval '10 minutes';
  select * into g from public.pagamentos where mensalidade_id = m.id and status in ('criando','pendente');
  if g.id is null then
    insert into public.pagamentos (mensalidade_id, valor, expira_em) values (m.id, m.valor, date_trunc('second', now()) + interval '24 hours') returning * into g;
  end if;
  return jsonb_build_object('id', g.id, 'status', g.status, 'valor', g.valor, 'expira_em', g.expira_em, 'qr_code', g.qr_code, 'qr_base64', g.qr_base64,
    'cpf', doc, 'email', (select email from public.perfis where id = p_conta), 'nome', (select nome from public.perfis where id = p_conta),
    'descricao', 'Mensalidade Double Tiger ' || to_char(m.competencia, 'MM/YYYY'));
end $$;

create function public.gravar_pix(p_pagamento uuid, p_mp_id text, p_qr text, p_base64 text) returns void language sql security definer set search_path = ''
as $$ update public.pagamentos set mp_id = p_mp_id, qr_code = p_qr, qr_base64 = p_base64,
        status = case when status = 'criando' then 'pendente' else status end where id = p_pagamento and (mp_id is null or mp_id = p_mp_id) $$;

-- Aplica o estado consultado no Mercado Pago. Pode ser repetida sem efeito duplicado.
create function public.aplicar_pagamento(p_pagamento uuid, p_mp_id text, p_status text, p_valor int, p_pago_em timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare g public.pagamentos; m public.mensalidades; novo text;
begin
  select mensalidade_id into m.id from public.pagamentos where id = p_pagamento;
  if m.id is null then return 'desconhecido'; end if;
  select * into m from public.mensalidades where id = m.id for update;
  select * into g from public.pagamentos where id = p_pagamento for update;
  if g.mp_id is not null and g.mp_id <> p_mp_id then return 'divergente'; end if;
  novo := case p_status when 'approved' then 'aprovado' when 'refunded' then 'devolvido' when 'charged_back' then 'contestado'
    when 'in_mediation' then 'contestado' when 'cancelled' then 'cancelado' when 'rejected' then 'cancelado' else 'pendente' end;
  if novo = 'pendente' then return 'sem mudança'; end if;
  -- Um aviso antigo de cancelamento não desfaz pagamento já aprovado.
  if novo = 'cancelado' and g.status in ('aprovado','devolvido','contestado') then return 'sem mudança'; end if;
  if g.status = novo then return 'sem mudança'; end if;
  if g.status = 'devolvido' then return 'sem mudança'; end if;

  update public.pagamentos set status = novo, mp_id = p_mp_id, pago_em = coalesce(pago_em, case when novo = 'aprovado' then coalesce(p_pago_em, now()) end) where id = g.id;
  if novo = 'aprovado' then
    if m.pagamento_id = g.id and m.status = 'contestada' then
      update public.mensalidades set status = 'paga', paga_em = coalesce(g.pago_em, p_pago_em, now()) where id = m.id;
    elsif m.status = 'aberta' and p_valor = g.valor and g.valor = m.valor then
      update public.mensalidades set status = 'paga', forma = 'pix', pagamento_id = g.id, paga_em = coalesce(p_pago_em, now()) where id = m.id;
      -- Outro Pix vivo da mesma mensalidade não deve mais ser pago.
      update public.pagamentos set status = 'a_cancelar' where mensalidade_id = m.id and id <> g.id and status in ('criando','pendente');
      perform app.avisar(m.pagador_id, 'pago', 'Pagamento confirmado', app.reais(m.valor) || ' por Pix. Obrigado!', '/pagamento/', m.id);
    else
      update public.pagamentos set conferir = case when p_valor <> g.valor or (m.status = 'aberta' and g.valor <> m.valor)
        then 'Valor diferente da mensalidade' else 'Pagamento repetido ou de mensalidade encerrada' end where id = g.id;
      perform app.avisar_gestores('conferir', 'Pix para conferir', app.reais(p_valor) || ' recebido e não aplicado a uma mensalidade.', '/painel/pagamentos/');
    end if;
  elsif m.pagamento_id = g.id then
    update public.mensalidades set status = case novo when 'devolvido' then 'estornada' else 'contestada' end, paga_em = null where id = m.id;
    if novo = 'contestado' then perform app.avisar_gestores('contestado', 'Pix contestado', app.reais(g.valor) || ' em análise.', '/painel/pagamentos/'); end if;
  elsif novo = 'devolvido' then
    update public.pagamentos set conferir = null where id = g.id;
  end if;
  return novo;
end $$;

create function public.registrar_evento(p_chave text, p_tipo text, p_recurso text) returns int language sql security definer set search_path = ''
as $$ insert into public.eventos_mp (chave, tipo, recurso) values (p_chave, p_tipo, p_recurso)
      on conflict (chave) do update set vezes = public.eventos_mp.vezes + 1 returning vezes $$;

-- ---------- quem pode chamar o quê ----------
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.hoje(), app.eh_professor(), app.eh_gestor(), app.ve_aluno(uuid), app.eh_membro(), app.aluno_da_foto(text) to authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function
  public.aceitar_termo(text), public.meu_contexto(), public.cadastrar_aluno(jsonb), public.trocar_convite(uuid,text), public.responder_convite(uuid,boolean),
  public.editar_aluno(uuid,text,text,text), public.pedir_graduacao(uuid,int), public.salvar_cpf(text), public.ler_avisos(), public.pedir_privacidade(text),
  public.listar_treinos(), public.painel_alunos(), public.decidir_cadastro(uuid,boolean,int,bigint,text), public.decidir_graduacao(bigint,boolean,text),
  public.salvar_aluno(jsonb), public.painel_pagamentos(date,bigint), public.salvar_configuracao(int,int,int,int), public.definir_cobranca(uuid,int,int,text),
  public.definir_acesso(text,boolean,boolean), public.gerir_mensalidade(uuid,text,text,int), public.resolver_conferencia(uuid),
  public.excluir_dados_aluno(uuid), public.resolver_privacidade(bigint)
to authenticated;
revoke execute on function public.tornar_gestor(text) from service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------- rotina automática ----------
-- Chama a função "rotina" quando os dois segredos existem no Vault; sem eles, roda só a parte do banco.
create function app.disparar_rotina() returns void language plpgsql security definer set search_path = '' as $$
declare u text; s text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'url_projeto';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'segredo_rotina';
  if u is null or s is null then perform public.rotina_diaria(); return; end if;
  perform net.http_post(url := rtrim(u, '/') || '/functions/v1/rotina', body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-segredo', s), timeout_milliseconds := 120000);
end $$;
revoke execute on function app.disparar_rotina() from public, anon, authenticated;
-- De hora em hora, das 8h às 20h de Brasília.
select cron.schedule('double-tiger-rotina', '7 11-23 * * *', 'select app.disparar_rotina()');
