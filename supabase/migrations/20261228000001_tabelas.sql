-- Double Tiger: tabelas e permissões de leitura.
-- Toda escrita sensível passa pelas funções do arquivo seguinte.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

create table public.configuracao (
  id int primary key default 1 check (id = 1),
  valor_individual int not null default 10000 check (valor_individual >= 0),
  valor_familia int not null default 8000 check (valor_familia >= 0),
  familia_minimo int not null default 2 check (familia_minimo >= 2),
  dia_vencimento int not null default 10 check (dia_vencimento between 1 and 28),
  termo_versao text not null default '2026-12'
);
comment on table public.configuracao is 'Valores em centavos.';

create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  email text not null,
  professor boolean not null default false,
  gestor boolean not null default false,
  dia_vencimento int check (dia_vencimento between 1 and 28),
  termo_versao text,
  termo_aceito_em timestamptz,
  criado_em timestamptz not null default now(),
  check (professor or not gestor)
);
create index on public.perfis (lower(email));

create table public.dados_pagador (
  conta_id uuid primary key references public.perfis(id) on delete cascade,
  cpf text not null check (cpf ~ '^\d{11}$')
);

create table public.graduacoes (
  id int primary key,
  nome text not null,
  cor text not null,
  cor2 text,
  dan int
);

create table public.polos (
  id bigint generated always as identity primary key,
  nome text not null check (length(nome) between 1 and 120),
  cidade text not null,
  endereco text,
  mapa_url text check (mapa_url is null or mapa_url ~ '^https://'),
  ativo boolean not null default true,
  ordem int not null default 0
);

create table public.instrutores (
  id bigint generated always as identity primary key,
  nome text not null,
  telefone text check (telefone is null or telefone ~ '^\d{10,11}$'),
  mostrar_telefone boolean not null default false
);

create table public.aulas (
  id bigint generated always as identity primary key,
  polo_id bigint not null references public.polos(id) on delete cascade,
  instrutor_id bigint references public.instrutores(id) on delete set null,
  dias int[] not null check (dias <@ array[0,1,2,3,4,5,6] and cardinality(dias) > 0),
  inicio time not null,
  fim time not null,
  turma text,
  check (fim > inicio)
);
create index on public.aulas (polo_id);

create sequence public.matricula_seq;
create table public.alunos (
  id uuid primary key default gen_random_uuid(),
  matricula int unique,
  conta_id uuid unique references public.perfis(id) on delete set null,
  responsavel_id uuid references public.perfis(id) on delete set null,
  login_email text,
  nome text not null check (length(trim(nome)) between 3 and 120),
  nascimento date,
  inicio date,
  telefone text check (telefone is null or telefone ~ '^\d{10,11}$'),
  foto_path text,
  graduacao_id int references public.graduacoes(id),
  polo_id bigint references public.polos(id) on delete set null,
  status text not null default 'pendente'
    check (status in ('aguardando_responsavel','pendente','ativo','recusado','inativo')),
  pre_aprovado boolean not null default false,
  motivo_recusa text,
  valor_especial int check (valor_especial >= 0),
  cobranca_desde date,
  criado_em timestamptz not null default now(),
  check (responsavel_id is null or responsavel_id is distinct from conta_id)
);
create index on public.alunos (responsavel_id);
create unique index on public.alunos (lower(login_email)) where conta_id is null;
comment on column public.alunos.responsavel_id is 'Quem paga por este aluno. Obrigatório para menores.';

create table public.convites_responsavel (
  id uuid primary key default gen_random_uuid(),
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  email text not null,
  status text not null default 'pendente' check (status in ('pendente','aceito','recusado','cancelado')),
  criado_em timestamptz not null default now()
);
create unique index on public.convites_responsavel (aluno_id) where status = 'pendente';

create table public.consentimentos (
  id bigint generated always as identity primary key,
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  responsavel_id uuid references public.perfis(id) on delete set null,
  responsavel_nome text not null,
  termo_versao text not null,
  aceito_em timestamptz not null default now()
);

create table public.pedidos_graduacao (
  id bigint generated always as identity primary key,
  aluno_id uuid not null references public.alunos(id) on delete cascade,
  graduacao_id int not null references public.graduacoes(id),
  origem text not null default 'pedido' check (origem in ('cadastro','pedido','professor')),
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  motivo text,
  criado_em timestamptz not null default now(),
  decidido_por uuid references public.perfis(id) on delete set null,
  decidido_em timestamptz
);
create unique index on public.pedidos_graduacao (aluno_id) where status = 'pendente';

create table public.noticias (
  id bigint generated always as identity primary key,
  titulo text not null check (length(trim(titulo)) between 1 and 160),
  texto text not null default '',
  imagem_path text,
  publicado_em timestamptz not null default now(),
  autor_id uuid references public.perfis(id) on delete set null
);

create table public.mensalidades (
  id uuid primary key default gen_random_uuid(),
  pagador_id uuid not null references public.perfis(id) on delete restrict,
  competencia date not null check (extract(day from competencia) = 1),
  vencimento date not null,
  valor int not null check (valor > 0),
  status text not null default 'aberta'
    check (status in ('aberta','paga','cancelada','estornada','contestada')),
  forma text check (forma in ('pix','dinheiro')),
  pagamento_id uuid,
  paga_em timestamptz,
  baixa_por uuid references public.perfis(id) on delete set null,
  observacao text,
  criado_em timestamptz not null default now(),
  unique (pagador_id, competencia),
  check ((status = 'paga') = (paga_em is not null))
);
create index on public.mensalidades (status, vencimento);

create table public.mensalidade_itens (
  mensalidade_id uuid not null references public.mensalidades(id) on delete cascade,
  aluno_id uuid not null references public.alunos(id) on delete restrict,
  competencia date not null,
  valor int not null check (valor >= 0),
  primary key (mensalidade_id, aluno_id),
  unique (aluno_id, competencia)
);

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  mensalidade_id uuid not null references public.mensalidades(id) on delete restrict,
  mp_id text unique,
  valor int not null,
  status text not null default 'criando' check (status in
    ('criando','pendente','expirado','a_cancelar','cancelado','aprovado','devolvido','contestado')),
  conferir text,
  qr_code text,
  qr_base64 text,
  expira_em timestamptz not null,
  pago_em timestamptz,
  criado_em timestamptz not null default now()
);
-- No máximo um Pix vivo por mensalidade.
create unique index pagamento_vivo on public.pagamentos (mensalidade_id) where status in ('criando','pendente');
alter table public.mensalidades add foreign key (pagamento_id) references public.pagamentos(id);

create table public.eventos_mp (
  chave text primary key,
  tipo text,
  recurso text,
  vezes int not null default 1,
  recebido_em timestamptz not null default now()
);

create table public.avisos (
  id bigint generated always as identity primary key,
  conta_id uuid not null references public.perfis(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  texto text not null default '',
  link text,
  mensalidade_id uuid references public.mensalidades(id) on delete cascade,
  lido_em timestamptz,
  criado_em timestamptz not null default now(),
  unique (conta_id, mensalidade_id, tipo)
);

create table public.fila_emails (
  id bigint generated always as identity primary key,
  para text not null,
  assunto text not null,
  corpo text not null,
  mensalidade_id uuid references public.mensalidades(id) on delete cascade,
  tentativas int not null default 0,
  enviado_em timestamptz,
  erro text,
  criado_em timestamptz not null default now()
);

create table public.pedidos_privacidade (
  id bigint generated always as identity primary key,
  conta_id uuid references public.perfis(id) on delete set null,
  texto text not null,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now()
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  autor_id uuid,
  acao text not null,
  alvo text,
  dados jsonb,
  em timestamptz not null default now()
);

-- ---------- ajudantes de permissão ----------
create function app.hoje() returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create function app.eh_professor() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select professor from public.perfis where id = (select auth.uid())), false) $$;

create function app.eh_gestor() returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select gestor from public.perfis where id = (select auth.uid())), false) $$;

create function app.ve_aluno(p uuid) returns boolean language sql stable security definer set search_path = ''
as $$ select app.eh_professor() or exists (select 1 from public.alunos
  where id = p and (select auth.uid()) in (conta_id, responsavel_id)) $$;

-- Quem já faz parte da equipe (para as notícias).
create function app.eh_membro() returns boolean language sql stable security definer set search_path = ''
as $$ select app.eh_professor() or exists (select 1 from public.alunos
  where status = 'ativo' and (select auth.uid()) in (conta_id, responsavel_id)) $$;

create function app.aluno_da_foto(caminho text) returns uuid language sql immutable set search_path = ''
as $$ select case when caminho ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' then split_part(caminho,'/',1)::uuid end $$;

grant execute on all functions in schema app to authenticated, service_role;

-- ---------- RLS ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant usage on all sequences in schema public to service_role;

grant select on public.configuracao, public.perfis, public.dados_pagador, public.graduacoes, public.polos,
  public.instrutores, public.aulas, public.alunos, public.pedidos_graduacao, public.noticias, public.mensalidades,
  public.mensalidade_itens, public.avisos, public.auditoria, public.pedidos_privacidade, public.consentimentos to authenticated;
-- O aluno não lê colunas internas do Mercado Pago além do necessário.
grant select (id, mensalidade_id, valor, status, conferir, expira_em, pago_em, criado_em) on public.pagamentos to authenticated;

create policy ler on public.configuracao for select to authenticated using (true);
create policy ler on public.graduacoes for select to authenticated using (true);
create policy ler on public.perfis for select to authenticated using (id = (select auth.uid()) or (select app.eh_professor()));
create policy ler on public.dados_pagador for select to authenticated using (conta_id = (select auth.uid()) or (select app.eh_professor()));
create policy ler on public.alunos for select to authenticated using (
  (select auth.uid()) in (conta_id, responsavel_id) or (select app.eh_professor()));
create policy ler on public.pedidos_graduacao for select to authenticated using (app.ve_aluno(aluno_id));
create policy ler on public.consentimentos for select to authenticated using (responsavel_id = (select auth.uid()) or (select app.eh_professor()));
create policy ler on public.mensalidades for select to authenticated using (pagador_id = (select auth.uid()) or (select app.eh_professor()));
create policy ler on public.mensalidade_itens for select to authenticated using (
  exists (select 1 from public.mensalidades m where m.id = mensalidade_id));
create policy ler on public.pagamentos for select to authenticated using (
  exists (select 1 from public.mensalidades m where m.id = mensalidade_id));
create policy ler on public.avisos for select to authenticated using (conta_id = (select auth.uid()));
create policy ler on public.auditoria for select to authenticated using ((select app.eh_gestor()));
create policy ler on public.pedidos_privacidade for select to authenticated using (
  conta_id = (select auth.uid()) or (select app.eh_gestor()));

-- Conteúdo que professores editam direto.
create policy ler on public.noticias for select to authenticated using ((select app.eh_membro()));
create policy ler on public.polos for select to authenticated using (ativo or (select app.eh_professor()));
create policy ler on public.aulas for select to authenticated using (true);
create policy ler on public.instrutores for select to authenticated using ((select app.eh_professor()));
do $$ declare t text; begin
  foreach t in array array['noticias','polos','aulas','instrutores'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy criar on public.%I for insert to authenticated with check ((select app.eh_professor()))', t);
    execute format('create policy mudar on public.%I for update to authenticated using ((select app.eh_professor())) with check ((select app.eh_professor()))', t);
    execute format('create policy apagar on public.%I for delete to authenticated using ((select app.eh_professor()))', t);
  end loop;
end $$;

-- ---------- arquivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('fotos','fotos',false,1048576,array['image/jpeg']),
  ('noticias','noticias',false,3145728,array['image/jpeg']);

create policy "fotos ler" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and app.ve_aluno(app.aluno_da_foto(name)));
create policy "fotos enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and app.ve_aluno(app.aluno_da_foto(name)));
create policy "fotos apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and app.ve_aluno(app.aluno_da_foto(name)));
create policy "noticias ler" on storage.objects for select to authenticated
  using (bucket_id = 'noticias' and (select app.eh_membro()));
create policy "noticias enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'noticias' and (select app.eh_professor()));
create policy "noticias apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'noticias' and (select app.eh_professor()));
