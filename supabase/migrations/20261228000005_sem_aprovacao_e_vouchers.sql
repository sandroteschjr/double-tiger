-- 1. Cadastro e graduação valem na hora, sem aprovação de professor. Menor continua dependendo do responsável.
create function app.ativar_aluno(p_aluno uuid) returns void language plpgsql security definer set search_path = '' as $$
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
  perform app.gerar_mensalidades(coalesce(a.responsavel_id, a.conta_id));
end $$;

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
  if st = 'pendente' then perform app.ativar_aluno(aid); end if;
  return aid;
exception when unique_violation then
  raise exception 'Já existe um cadastro com estes dados.' using errcode = 'P0001';
end $$;

create or replace function public.responder_convite(p_convite uuid, p_aceito boolean) returns void language plpgsql security definer set search_path = '' as $$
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
  update public.alunos set responsavel_id = auth.uid(), status = 'pendente' where id = a.id;
  perform app.ativar_aluno(a.id);
  perform app.avisar(a.conta_id, 'responsavel', 'Seu responsável autorizou o cadastro', '', '/');
end $$;

drop function public.pedir_graduacao(uuid,int);
drop function public.decidir_graduacao(bigint,boolean,text);
drop function public.decidir_cadastro(uuid,boolean,int,bigint,text);
create function public.mudar_graduacao(p_aluno uuid, p_graduacao int) returns void language plpgsql security definer set search_path = '' as $$
declare a public.alunos; g text;
begin
  select * into a from public.alunos where id = p_aluno and auth.uid() in (conta_id, responsavel_id) for update;
  perform app.exigir(a.status = 'ativo', 'Seu cadastro ainda não está ativo.');
  select nome into g from public.graduacoes where id = p_graduacao;
  perform app.exigir(g is not null, 'Escolha a graduação.');
  if p_graduacao is not distinct from a.graduacao_id then return; end if;
  update public.alunos set graduacao_id = p_graduacao where id = a.id;
  insert into public.pedidos_graduacao (aluno_id, graduacao_id, status, decidido_por, decidido_em)
    values (a.id, p_graduacao, 'aprovado', auth.uid(), now());
  perform app.auditar('mudou a própria graduação', a.nome, jsonb_build_object('aluno', a.id, 'graduacao', g));
end $$;

-- 2. Vouchers: desconto ou isenção de uma mensalidade.
alter table public.mensalidades drop constraint mensalidades_forma_check;
alter table public.mensalidades add constraint mensalidades_forma_check check (forma in ('pix','dinheiro','voucher'));
alter table public.mensalidades add column desconto int not null default 0 check (desconto >= 0);
create table public.vouchers (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{5,20}$'),
  percentual int check (percentual between 1 and 100),
  valor int check (valor > 0),
  aluno_id uuid references public.alunos(id) on delete cascade, -- vazio: qualquer aluno, uma vez por pessoa
  usos_max int not null default 1 check (usos_max between 1 and 1000),
  validade date,
  motivo text check (length(motivo) <= 200),
  ativo boolean not null default true,
  criado_por uuid references public.perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  check ((percentual is null) <> (valor is null))
);
create table public.voucher_usos (
  mensalidade_id uuid primary key references public.mensalidades(id) on delete cascade,
  voucher_id uuid not null references public.vouchers(id) on delete cascade,
  conta_id uuid not null references public.perfis(id) on delete cascade,
  desconto int not null check (desconto > 0),
  usado_em timestamptz not null default now()
);
create index on public.voucher_usos (voucher_id);
alter table public.vouchers enable row level security;
alter table public.voucher_usos enable row level security;
revoke all on public.vouchers, public.voucher_usos from anon, authenticated;
grant all on public.vouchers, public.voucher_usos to service_role;

create function app.mudar_valor(p_mensalidade uuid, p_valor int) returns void language plpgsql security definer set search_path = '' as $$
declare antes int; dif int;
begin
  select valor into antes from public.mensalidades where id = p_mensalidade for update;
  update public.mensalidades set valor = p_valor where id = p_mensalidade;
  update public.mensalidade_itens set valor = floor(valor::numeric * p_valor / antes) where mensalidade_id = p_mensalidade;
  select p_valor - sum(valor) into dif from public.mensalidade_itens where mensalidade_id = p_mensalidade;
  update public.mensalidade_itens set valor = valor + dif where mensalidade_id = p_mensalidade
    and aluno_id = (select aluno_id from public.mensalidade_itens where mensalidade_id = p_mensalidade order by valor desc, aluno_id limit 1);
end $$;

create or replace function public.gerir_mensalidade(p_id uuid, p_acao text, p_obs text default null, p_valor int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mensalidades;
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
    perform app.exigir(m.status in ('cancelada','estornada') or (m.status = 'paga' and m.forma in ('dinheiro','voucher')), 'Esta mensalidade não pode ser reaberta.');
    update public.mensalidades set status = 'aberta', forma = null, paga_em = null, baixa_por = null, pagamento_id = null, observacao = p_obs where id = m.id;
    -- Voucher que isentou o mês volta a ficar disponível.
    if m.forma = 'voucher' then
      delete from public.voucher_usos where mensalidade_id = m.id;
      update public.mensalidades set desconto = 0 where id = m.id;
    end if;
  elsif p_acao = 'valor' then
    perform app.exigir(m.status = 'aberta' and p_valor > 0, 'Informe um valor para uma mensalidade em aberto.');
    perform app.mudar_valor(m.id, p_valor);
    update public.mensalidades set observacao = p_obs where id = m.id;
  else raise exception 'Ação desconhecida.' using errcode = 'P0001'; end if;
  -- Qualquer Pix ainda vivo deixa de valer.
  update public.pagamentos set status = 'a_cancelar' where mensalidade_id = m.id and status in ('criando','pendente');
  perform app.auditar(p_acao || ' mensalidade', m.id::text, jsonb_build_object('antes', m.status, 'valor', coalesce(p_valor, m.valor), 'obs', p_obs));
end $$;

create function public.usar_voucher(p_mensalidade uuid, p_codigo text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.mensalidades; v public.vouchers; d int; isento boolean;
begin
  select * into m from public.mensalidades where id = p_mensalidade and pagador_id = auth.uid() for update;
  perform app.exigir(m.id is not null, 'Mensalidade não encontrada.');
  perform app.exigir(m.status = 'aberta', 'Esta mensalidade não está em aberto.');
  perform app.exigir(not exists (select 1 from public.voucher_usos where mensalidade_id = m.id), 'Esta mensalidade já tem um voucher.');
  -- A trava no voucher impede que dois usos simultâneos passem do limite.
  select * into v from public.vouchers where codigo = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  perform app.exigir(coalesce(v.ativo and (v.validade is null or v.validade >= app.hoje())
    and (select count(*) from public.voucher_usos where voucher_id = v.id) < v.usos_max
    and (v.aluno_id is null or exists (select 1 from public.mensalidade_itens where mensalidade_id = m.id and aluno_id = v.aluno_id)), false),
    'Voucher inválido, vencido ou já usado.');
  perform app.exigir(v.aluno_id is not null or not exists (select 1 from public.voucher_usos where voucher_id = v.id and conta_id = auth.uid()),
    'Você já usou este voucher.');
  d := least(m.valor, coalesce(v.valor, greatest(1, round(m.valor * v.percentual / 100.0)::int)));
  isento := d = m.valor;
  insert into public.voucher_usos (mensalidade_id, voucher_id, conta_id, desconto) values (m.id, v.id, auth.uid(), d);
  if isento then
    update public.mensalidades set status = 'paga', forma = 'voucher', paga_em = now(), desconto = d, observacao = 'Voucher ' || v.codigo where id = m.id;
    perform app.avisar(m.pagador_id, 'pago', 'Mensalidade isenta', 'Voucher aplicado. Você está em dia.', '/pagamento/', m.id);
  else
    perform app.mudar_valor(m.id, m.valor - d);
    update public.mensalidades set desconto = d, observacao = 'Voucher ' || v.codigo where id = m.id;
  end if;
  -- Um Pix gerado com o valor antigo deixa de valer.
  update public.pagamentos set status = 'a_cancelar' where mensalidade_id = m.id and status in ('criando','pendente');
  perform app.auditar('usou voucher', v.codigo, jsonb_build_object('mensalidade', m.id, 'desconto', d));
  return jsonb_build_object('isento', isento, 'desconto', d, 'valor', case when isento then 0 else m.valor - d end);
end $$;

create function public.criar_voucher(p jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(regexp_replace(coalesce(p->>'codigo', ''), '[^A-Za-z0-9]', '', 'g'));
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem criar vouchers.');
  if c = '' then c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)); end if;
  perform app.exigir(length(c) between 5 and 20, 'Use um código com 5 a 20 letras ou números.');
  perform app.exigir(coalesce((p->>'percentual')::int between 1 and 100, (p->>'valor')::int > 0, false), 'Confira o desconto.');
  perform app.exigir(coalesce((p->>'usos')::int, 1) between 1 and 1000, 'Confira a quantidade de usos.');
  perform app.exigir(nullif(p->>'validade', '') is null or (p->>'validade')::date >= app.hoje(), 'A validade já passou.');
  insert into public.vouchers (codigo, percentual, valor, aluno_id, usos_max, validade, motivo, criado_por)
  values (c, (p->>'percentual')::int, case when p->>'percentual' is null then (p->>'valor')::int end, nullif(p->>'aluno', '')::uuid,
    coalesce((p->>'usos')::int, 1), nullif(p->>'validade', '')::date, nullif(trim(p->>'motivo'), ''), auth.uid());
  perform app.auditar('criou voucher', c, p);
  return c;
exception when unique_violation then
  raise exception 'Já existe um voucher com este código.' using errcode = 'P0001';
end $$;

create function public.ativar_voucher(p_id uuid, p_ativo boolean) returns void language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem mudar vouchers.');
  update public.vouchers set ativo = p_ativo where id = p_id returning codigo into c;
  perform app.exigir(c is not null, 'Voucher não encontrado.');
  perform app.auditar(case when p_ativo then 'reativou voucher' else 'desativou voucher' end, c);
end $$;

create function public.listar_vouchers() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.exigir(app.eh_gestor(), 'Somente gestores podem ver vouchers.');
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'codigo', v.codigo, 'percentual', v.percentual, 'valor', v.valor,
      'aluno', (select nome from public.alunos where id = v.aluno_id), 'usos_max', v.usos_max, 'validade', v.validade, 'motivo', v.motivo, 'ativo', v.ativo,
      'vencido', coalesce(v.validade < app.hoje(), false),
      'usos', coalesce((select jsonb_agg(jsonb_build_object('nome', p.nome, 'mes', m.competencia, 'desconto', u.desconto) order by u.usado_em desc)
        from public.voucher_usos u join public.perfis p on p.id = u.conta_id join public.mensalidades m on m.id = u.mensalidade_id
        where u.voucher_id = v.id), '[]')) order by v.ativo desc, v.criado_em desc) from public.vouchers v), '[]');
end $$;

revoke execute on function app.ativar_aluno(uuid), app.mudar_valor(uuid,int) from public, anon, authenticated;
revoke execute on function public.mudar_graduacao(uuid,int), public.usar_voucher(uuid,text), public.criar_voucher(jsonb),
  public.ativar_voucher(uuid,boolean), public.listar_vouchers() from public, anon;
grant execute on function public.mudar_graduacao(uuid,int), public.usar_voucher(uuid,text), public.criar_voucher(jsonb),
  public.ativar_voucher(uuid,boolean), public.listar_vouchers() to authenticated, service_role;

-- 3. Quem estava esperando aprovação passa a valer agora.
update public.alunos a set graduacao_id = q.graduacao_id from public.pedidos_graduacao q where q.aluno_id = a.id and q.status = 'pendente' and a.status = 'ativo';
update public.pedidos_graduacao q set status = 'aprovado', decidido_em = now() from public.alunos a where a.id = q.aluno_id and q.status = 'pendente' and a.status = 'ativo';
select app.ativar_aluno(id) from public.alunos where status = 'pendente';
update public.avisos set link = '/painel/alunos/' where link = '/painel/aprovacoes/';
