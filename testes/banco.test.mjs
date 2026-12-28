import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { conta, alunoAtivo, mensalidade, ficha, anosAtras, sql, db, URL_SB, ANON } from './ajuda.mjs';
after(() => db.end());
const gestor = await conta('Gestora Teste', { gestor: true });
const prof = await conta('Professor Teste', { professor: true });

test('aluno não lê nem altera dados de outro', async () => {
  const a = await alunoAtivo(prof, 'Aluna Um'), b = await alunoAtivo(prof, 'Aluno Dois');
  const mb = await mensalidade(b);
  await b.rpc('salvar_cpf', { p_cpf: '529.982.247-25' });
  for (const [t, col, id] of [['alunos', 'id', b.aluno], ['mensalidades', 'id', mb], ['dados_pagador', 'conta_id', b.id], ['perfis', 'id', b.id], ['pedidos_graduacao', 'aluno_id', b.aluno], ['mensalidade_itens', 'aluno_id', b.aluno]]) {
    const r = await a.c.from(t).select('*').eq(col, id);
    assert.deepEqual(r.data, [], `${t} vazou`);
    assert.equal((await b.c.from(t).select('*').eq(col, id)).data.length > 0, true, `${t}: o dono deve ver`);
  }
  await assert.rejects(a.rpc('editar_aluno', { p_id: b.aluno, p_nome: 'Invadido', p_telefone: '', p_foto: null }), /não encontrado/);
  await assert.rejects(a.rpc('pedir_graduacao', { p_aluno: b.aluno, p_graduacao: 5 }));
});

test('aluno não consegue se promover, pagar ou mexer em valores', async () => {
  const a = await alunoAtivo(prof, 'Aluno Esperto'); const m = await mensalidade(a);
  assert.ok((await a.c.from('perfis').update({ professor: true, gestor: true }).eq('id', a.id)).error);
  assert.ok((await a.c.from('mensalidades').update({ status: 'paga' }).eq('id', m)).error);
  assert.ok((await a.c.from('alunos').update({ valor_especial: 0 }).eq('id', a.aluno)).error);
  assert.ok((await a.c.from('noticias').insert({ titulo: 'x' })).error);
  for (const [f, p] of [['aplicar_pagamento', { p_pagamento: m, p_mp_id: '1', p_status: 'approved', p_valor: 1, p_pago_em: null }], ['tornar_gestor', { p_email: a.email }],
    ['rotina_diaria', {}], ['reservar_pix', { p_mensalidade: m, p_conta: a.id }], ['gravar_pix', { p_pagamento: m, p_mp_id: '1', p_qr: '', p_base64: '' }],
    ['painel_alunos', {}], ['painel_pagamentos', { p_mes: '2026-01-01' }], ['gerir_mensalidade', { p_id: m, p_acao: 'dinheiro' }],
    ['salvar_configuracao', { p_individual: 1, p_familia: 1, p_minimo: 2, p_dia: 1 }], ['definir_acesso', { p_email: a.email, p_professor: true, p_gestor: true }],
    ['criar_voucher', { p: { percentual: 100 } }], ['listar_vouchers', {}], ['excluir_dados_aluno', { p_aluno: a.aluno }], ['salvar_aluno', { p: ficha('X Y Z', 20) }]])
    await assert.rejects(a.rpc(f, p), undefined, f);
  assert.equal((await a.c.from('auditoria').select('*')).data.length, 0);
  assert.ok((await a.c.from('fila_emails').select('*')).error);
  assert.ok((await a.c.from('pagamentos').select('mp_id')).error);
});

test('visitante sem login não lê nada', async () => {
  const v = createClient(URL_SB, ANON, { auth: { persistSession: false } });
  for (const t of ['alunos', 'polos', 'perfis', 'noticias', 'mensalidades', 'configuracao']) assert.ok((await v.from(t).select('*')).error, t);
  assert.ok((await v.rpc('listar_treinos')).error); assert.ok((await v.rpc('meu_contexto')).error);
});

test('professor vê tudo, mas só gestor mexe em dinheiro e acessos', async () => {
  const a = await alunoAtivo(prof, 'Aluno Visto'); const m = await mensalidade(a);
  assert.ok((await prof.rpc('painel_alunos')).some((x) => x.id === a.aluno));
  assert.equal((await prof.c.from('mensalidades').select('id').eq('id', m)).data.length, 1);
  await assert.rejects(prof.rpc('gerir_mensalidade', { p_id: m, p_acao: 'dinheiro' }), /gestores/);
  await assert.rejects(prof.rpc('definir_acesso', { p_email: prof.email, p_professor: true, p_gestor: true }), /gestores/);
  await assert.rejects(prof.rpc('definir_cobranca', { p_aluno: a.aluno, p_valor: 0, p_dia: null, p_pagador_email: null }), /gestores/);
});

test('menor só fica ativo com autorização, e não acessa o pagamento', async () => {
  const filho = await conta('Filho Teste'), mae = await conta('Mãe Teste'), outro = await conta('Estranho Teste');
  const id = await filho.rpc('cadastrar_aluno', { p: ficha('Filho Teste', 12, { responsavel_email: mae.email }) });
  assert.equal((await filho.rpc('meu_contexto')).alunos[0].status, 'aguardando_responsavel');
  await assert.rejects(filho.rpc('mudar_graduacao', { p_aluno: id, p_graduacao: 5 }), /ativo/);
  const convite = (await mae.rpc('meu_contexto')).convites[0];
  assert.equal((await outro.rpc('meu_contexto')).convites.length, 0);
  await assert.rejects(outro.rpc('responder_convite', { p_convite: convite.id, p_aceito: true }), /não encontrado/);
  await assert.rejects(filho.rpc('responder_convite', { p_convite: convite.id, p_aceito: true }));
  await mae.rpc('responder_convite', { p_convite: convite.id, p_aceito: true });
  const m = await mensalidade({ id: mae.id, aluno: id });
  assert.equal((await filho.c.from('mensalidades').select('*')).data.length, 0);
  assert.equal((await mae.c.from('mensalidades').select('*')).data[0].id, m);
  const f = (await filho.rpc('meu_contexto')).alunos[0];
  assert.equal(f.pagador_sou_eu, false); assert.equal(f.menor, true); assert.equal(f.status, 'ativo');
  assert.equal((await sql('select count(*)::int n from consentimentos where aluno_id=$1', [id]))[0].n, 1);
});

test('cadastro e graduação valem na hora, com histórico; ninguém muda a dos outros', async () => {
  const a = await alunoAtivo(prof, 'Aluno Faixa'), b = await alunoAtivo(prof, 'Outro Faixa');
  let x = (await a.rpc('meu_contexto')).alunos[0];
  assert.equal(x.status, 'ativo'); assert.equal(x.graduacao.id, 3); assert.ok(x.matricula); assert.equal(x.pedido, null);
  await a.rpc('mudar_graduacao', { p_aluno: a.aluno, p_graduacao: 12 });
  await a.rpc('mudar_graduacao', { p_aluno: a.aluno, p_graduacao: 12 });
  x = (await a.rpc('meu_contexto')).alunos[0]; assert.equal(x.graduacao.id, 12); assert.equal(x.historico.length, 2);
  await assert.rejects(b.rpc('mudar_graduacao', { p_aluno: a.aluno, p_graduacao: 1 }), /ativo/);
  await assert.rejects(a.rpc('mudar_graduacao', { p_aluno: a.aluno, p_graduacao: 99 }), /graduação/);
});

test('quem se cadastra já vê a mensalidade do mês em atraso; família soma numa só', async () => {
  const ver = (u) => sql("select id,valor,status,vencimento<app.hoje() atrasada,competencia=date_trunc('month',app.hoje())::date mes,(select count(*)::int from mensalidade_itens where mensalidade_id=m.id) n from mensalidades m where pagador_id=$1 and competencia<=app.hoje() order by competencia", [u.id]).then((l) => l.map(({ id, ...x }) => x));
  const a = await alunoAtivo(prof, 'Novo Devedor');
  assert.deepEqual(await ver(a), [{ valor: 10000, status: 'aberta', atrasada: true, mes: true, n: 1 }]);
  assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_atraso');
  await sql('select public.rotina_diaria()'); await a.rpc('meu_contexto'); assert.equal((await ver(a)).length, 1);
  const pai = await conta('Pai Novo'); const f = (n) => pai.rpc('cadastrar_aluno', { p: ficha(n, 10, { dependente: true, consentimento: true }) });
  await f('Filho Um'); assert.equal((await ver(pai))[0].valor, 10000);
  await f('Filho Dois'); assert.deepEqual(await ver(pai), [{ valor: 16000, status: 'aberta', atrasada: true, mes: true, n: 2 }]);
  await sql("update mensalidades set status='paga',forma='dinheiro',paga_em=now() where pagador_id=$1", [pai.id]);
  await f('Filho Três'); assert.equal((await ver(pai))[0].n, 2, 'mês pago não muda');
  // Pré-cadastrado pelo professor: aparece quando a pessoa entra
  const email = `pre-m${Date.now()}@teste.local`; await prof.rpc('salvar_aluno', { p: ficha('Prévio Devedor', 30, { login_email: email }) });
  const u = await conta('Prévio Devedor', { email }); await u.rpc('meu_contexto'); await u.rpc('meu_contexto'); assert.equal((await ver(u)).length, 1);
});

test('cobrança que começa no mês seguinte: aparece já, sem atraso e sem o mês atual', async () => {
  await sql("update configuracao set primeira_competencia=(date_trunc('month',app.hoje())+interval '1 month')::date");
  try {
    const a = await alunoAtivo(prof, 'Começa Depois'); await sql('select public.rotina_diaria()');
    const l = await sql("select valor,status,vencimento>app.hoje() futura,competencia>app.hoje() proximo from mensalidades where pagador_id=$1", [a.id]);
    assert.deepEqual(l, [{ valor: 10000, status: 'aberta', futura: true, proximo: true }]);
    assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_dia');
  } finally { await sql('update configuracao set primeira_competencia=null'); }
});

test('voucher: isenta ou desconta, respeita dono, limite e validade', async () => {
  const novo = (p) => gestor.rpc('criar_voucher', { p }); const usar = (u, m, c) => u.rpc('usar_voucher', { p_mensalidade: m, p_codigo: c });
  const a = await alunoAtivo(prof, 'Ana Voucher'), b = await alunoAtivo(prof, 'Beto Voucher'); let ma = await mensalidade(a, -4); const mb = await mensalidade(b, 4);
  await assert.rejects(a.rpc('criar_voucher', { p: { percentual: 100 } }), /gestores/); await assert.rejects(prof.rpc('criar_voucher', { p: { percentual: 100 } }), /gestores/);
  assert.ok((await a.c.from('vouchers').select('*')).error); assert.ok((await a.c.from('voucher_usos').select('*')).error);
  for (const p of [{}, { percentual: 0 }, { percentual: 101 }, { valor: -5 }, { percentual: 10, codigo: 'AB' }, { percentual: 10, usos: 0 }, { percentual: 10, validade: '2020-01-01' }]) await assert.rejects(novo(p));
  // Isenção só para Ana
  const c1 = await novo({ percentual: 100, aluno: a.aluno }); assert.match(c1, /^[A-Z0-9]{8}$/);
  await assert.rejects(usar(b, mb, c1), /inválido/); await assert.rejects(usar(b, ma, c1), /não encontrada/);
  assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_atraso');
  assert.deepEqual(await usar(a, ma, ' ' + c1.toLowerCase()), { isento: true, desconto: 10000, valor: 0 });
  assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_dia');
  assert.equal((await gestor.rpc('painel_pagamentos', { p_mes: (await sql('select competencia::text c from mensalidades where id=$1', [ma]))[0].c })).mensalidades.find((x) => x.id === ma).forma, 'voucher');
  await assert.rejects(usar(a, ma, c1), /em aberto/);
  // Desfazer devolve a cobrança e o uso
  await gestor.rpc('gerir_mensalidade', { p_id: ma, p_acao: 'reabrir' }); assert.equal((await usar(a, ma, c1)).isento, true);
  ma = await mensalidade(a, 5); const n = (await gestor.rpc('listar_vouchers')).find((v) => v.codigo === c1); assert.equal(n.usos.length, 0);
  // Desconto parcial, um por mensalidade, uma vez por pessoa
  const c2 = await novo({ valor: 2500, usos: 2, codigo: `des${Date.now()}` }); assert.equal((await usar(a, ma, c2)).valor, 7500);
  assert.deepEqual((await sql('select valor,desconto,status,(select sum(valor)::int from mensalidade_itens where mensalidade_id=m.id) itens from mensalidades m where id=$1', [ma]))[0], { valor: 7500, desconto: 2500, status: 'aberta', itens: 7500 });
  await assert.rejects(usar(a, ma, c1), /já tem um voucher/);
  // Dois usos ao mesmo tempo do último voucher: só um vale
  const c3 = await novo({ percentual: 100 }), c = await alunoAtivo(prof, 'Caio Voucher'), mc = await mensalidade(c, 4);
  const r = await Promise.allSettled([usar(b, mb, c3), usar(c, mc, c3)]); assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  // Vencido e desativado
  const d = await alunoAtivo(prof, 'Duda Voucher'), md = await mensalidade(d, 4); const c4 = await novo({ percentual: 50 }); const v4 = (await gestor.rpc('listar_vouchers')).find((v) => v.codigo === c4);
  await gestor.rpc('ativar_voucher', { p_id: v4.id, p_ativo: false }); await assert.rejects(usar(d, md, c4), /inválido/);
  await gestor.rpc('ativar_voucher', { p_id: v4.id, p_ativo: true }); await sql("update vouchers set validade=app.hoje()-1 where id=$1", [v4.id]); await assert.rejects(usar(d, md, c4), /inválido/); await assert.rejects(usar(d, md, 'NAOEXISTE'), /inválido/);
});

test('cobrança: individual R$ 100, família R$ 80 cada em uma só mensalidade, sem duplicar', async () => {
  // Vencimento daqui a 5 dias, qualquer que seja o dia do teste.
  const [{ dia }] = await sql("select extract(day from app.hoje()+5)::int dia"); if (dia > 28) return;
  const so = await alunoAtivo(prof, 'Aluno Sozinho'), pai = await conta('Pai Família');
  await sql('update perfis set dia_vencimento=$1 where id=any($2)', [dia, [so.id, pai.id]]);
  for (const n of ['Filha Aaa', 'Filho Bbb']) {
    const id = await pai.rpc('cadastrar_aluno', { p: ficha(n, 10, { dependente: true, consentimento: true }) });
  }
  await sql('delete from mensalidades where pagador_id=any($1)', [[so.id, pai.id]]);
  await Promise.all([1, 2, 3].map(() => sql('select public.rotina_diaria()')));
  const q = (u) => sql('select valor,(select count(*)::int from mensalidade_itens where mensalidade_id=m.id) n from mensalidades m where pagador_id=$1', [u.id]);
  assert.deepEqual(await q(so), [{ valor: 10000, n: 1 }]);
  assert.deepEqual(await q(pai), [{ valor: 16000, n: 2 }]);
});

test('bolsista não é cobrado e valor especial é respeitado', async () => {
  const [{ dia }] = await sql("select extract(day from app.hoje()+5)::int dia"); if (dia > 28) return;
  for (const [v, esperado] of [[0, []], [5000, [{ valor: 5000 }]]]) {
    const a = await alunoAtivo(prof, 'Aluno Especial');
    await sql('delete from mensalidades where pagador_id=$1', [a.id]);
    await gestor.rpc('definir_cobranca', { p_aluno: a.aluno, p_valor: v, p_dia: dia, p_pagador_email: null });
    await sql('select public.rotina_diaria()');
    assert.deepEqual(await sql('select valor from mensalidades where pagador_id=$1', [a.id]), esperado);
  }
});

test('lembretes: 3 dias antes, no dia, 3 e 10 depois, uma vez cada, sem multa', async () => {
  const a = await alunoAtivo(prof, 'Aluno Lembrado'); const m = await mensalidade(a, 4);
  const vistos = [];
  for (const d of [4, 3, 2, 0, -1, -3, -5, -10, -12]) {
    await sql('update mensalidades set vencimento=app.hoje()+$2::int where id=$1', [m, d]);
    await sql('select public.rotina_diaria()'); await sql('select public.rotina_diaria()');
    vistos.push((await sql('select count(*)::int n from avisos where mensalidade_id=$1', [m]))[0].n);
  }
  assert.deepEqual(vistos, [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal((await sql('select count(*)::int n from fila_emails where mensalidade_id=$1', [m]))[0].n, 4);
  assert.equal((await sql('select valor from mensalidades where id=$1', [m]))[0].valor, 10000);
  assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_atraso');
  await gestor.rpc('gerir_mensalidade', { p_id: m, p_acao: 'dinheiro', p_obs: 'recebido na aula' });
  assert.equal((await a.rpc('meu_contexto')).alunos[0].situacao, 'em_dia');
});

test('cadastro feito pelo professor se liga à conta pelo e-mail confirmado', async () => {
  const email = `pre${Date.now()}@teste.local`;
  const id = await prof.rpc('salvar_aluno', { p: ficha('Aluno Prévio', 30, { login_email: email }) });
  const u = await conta('Aluno Prévio', { email });
  assert.equal((await u.rpc('meu_contexto')).alunos[0].id, id);
});

test('endereço e telefone: obrigatórios no cadastro, editáveis e só para quem pode ver', async () => {
  const n = await conta('Aluno Endereço');
  await assert.rejects(n.rpc('cadastrar_aluno', { p: ficha('Aluno Endereço', 25, { endereco: ' ' }) }), /endereço/);
  await assert.rejects(n.rpc('cadastrar_aluno', { p: ficha('Aluno Endereço', 25, { telefone: '123' }) }), /telefone/);
  const a = await alunoAtivo(prof, 'Aluno Mudou'); const ler = async (u) => (await u.rpc('meu_contexto')).alunos[0]?.endereco;
  assert.match(await ler(a), /Rua Exemplo/);
  await a.rpc('editar_aluno', { p_id: a.aluno, p_nome: 'Aluno Mudou', p_telefone: '41900000000', p_foto: null, p_endereco: 'Rua Nova, 99, Curitiba' });
  await a.rpc('editar_aluno', { p_id: a.aluno, p_nome: 'Aluno Mudou', p_telefone: '41900000000', p_foto: null });
  assert.equal(await ler(a), 'Rua Nova, 99, Curitiba');
  assert.equal((await n.c.from('alunos').select('endereco')).data.length, 0);
  assert.equal((await prof.rpc('painel_alunos')).find((x) => x.id === a.aluno).endereco, 'Rua Nova, 99, Curitiba');
  await gestor.rpc('excluir_dados_aluno', { p_aluno: a.aluno });
  assert.equal((await sql('select endereco from alunos where id=$1', [a.aluno]))[0].endereco, null);
});

test('notícia aparece para todo cadastrado, inclusive menor aguardando, e não para quem não se cadastrou', async () => {
  const titulo = `Aviso ${Date.now()}`; assert.equal((await prof.c.from('noticias').insert({ titulo, texto: 'x' })).error, null);
  const ve = async (u) => (await u.c.from('noticias').select('id').eq('titulo', titulo)).data.length;
  const a = await alunoAtivo(prof, 'Lê Notícia'), menor = await conta('Menor Espera'), fora = await conta('Sem Cadastro');
  await menor.rpc('cadastrar_aluno', { p: ficha('Menor Espera', 12, { responsavel_email: 'resp-x@teste.local' }) });
  assert.deepEqual([await ve(a), await ve(menor), await ve(fora)], [1, 1, 0]);
});

test('CPF, telefone do professor, fotos e notícias', async () => {
  const a = await alunoAtivo(prof, 'Aluno Foto'), b = await alunoAtivo(prof, 'Aluno Curioso'), novo = await conta('Conta Nova');
  await assert.rejects(a.rpc('salvar_cpf', { p_cpf: '123.456.789-00' }), /inválido/);
  await a.rpc('salvar_cpf', { p_cpf: '529.982.247-25' });
  await sql("update instrutores set telefone='41900000000', mostrar_telefone=false where nome='Mestre Igor'");
  assert.ok(!JSON.stringify(await a.rpc('listar_treinos')).includes('41900000000'));
  const foto = `${a.aluno}/${crypto.randomUUID()}.jpg`, jpg = new Blob(['x'], { type: 'image/jpeg' });
  assert.equal((await a.c.storage.from('fotos').upload(foto, jpg)).error, null);
  assert.equal((await prof.c.storage.from('fotos').download(foto)).error, null);
  assert.ok((await b.c.storage.from('fotos').download(foto)).error);
  assert.ok((await b.c.storage.from('fotos').upload(`${a.aluno}/${crypto.randomUUID()}.jpg`, jpg)).error);
  await prof.c.from('noticias').insert({ titulo: 'Exame', texto: 'x' });
  assert.ok((await a.c.from('noticias').select('*')).data.length > 0);
  assert.equal((await novo.c.from('noticias').select('*')).data.length, 0);
});

test('exclusão de dados pessoais mantém só o financeiro', async () => {
  const a = await alunoAtivo(prof, 'Nome Sigiloso'); await mensalidade(a);
  await gestor.rpc('excluir_dados_aluno', { p_aluno: a.aluno });
  const [x] = await sql('select nome,nascimento,telefone,conta_id,status from alunos where id=$1', [a.aluno]);
  assert.deepEqual(x, { nome: 'Aluno removido', nascimento: null, telefone: null, conta_id: null, status: 'inativo' });
  assert.equal((await sql("select count(*)::int n from auditoria where alvo='Nome Sigiloso'"))[0].n, 0);
});
