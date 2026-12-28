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
    ['decidir_cadastro', { p_aluno: a.aluno, p_aprovar: true, p_graduacao: 19, p_polo: 1 }], ['excluir_dados_aluno', { p_aluno: a.aluno }], ['salvar_aluno', { p: ficha('X Y Z', 20) }]])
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
  await assert.rejects(prof.rpc('decidir_cadastro', { p_aluno: id, p_aprovar: true, p_graduacao: 1, p_polo: 1 }), /responsável/);
  const convite = (await mae.rpc('meu_contexto')).convites[0];
  assert.equal((await outro.rpc('meu_contexto')).convites.length, 0);
  await assert.rejects(outro.rpc('responder_convite', { p_convite: convite.id, p_aceito: true }), /não encontrado/);
  await assert.rejects(filho.rpc('responder_convite', { p_convite: convite.id, p_aceito: true }));
  await mae.rpc('responder_convite', { p_convite: convite.id, p_aceito: true });
  await prof.rpc('decidir_cadastro', { p_aluno: id, p_aprovar: true, p_graduacao: 1, p_polo: 1 });
  const m = await mensalidade({ id: mae.id, aluno: id });
  assert.equal((await filho.c.from('mensalidades').select('*')).data.length, 0);
  assert.equal((await mae.c.from('mensalidades').select('*')).data[0].id, m);
  const f = (await filho.rpc('meu_contexto')).alunos[0];
  assert.equal(f.pagador_sou_eu, false); assert.equal(f.menor, true); assert.equal(f.status, 'ativo');
  assert.equal((await sql('select count(*)::int n from consentimentos where aluno_id=$1', [id]))[0].n, 1);
});

test('graduação só muda com aprovação e guarda histórico', async () => {
  const a = await alunoAtivo(prof, 'Aluno Faixa');
  await a.rpc('pedir_graduacao', { p_aluno: a.aluno, p_graduacao: 4 });
  await assert.rejects(a.rpc('pedir_graduacao', { p_aluno: a.aluno, p_graduacao: 5 }), /aguardando/);
  let x = (await a.rpc('meu_contexto')).alunos[0];
  assert.equal(x.graduacao.id, 3); assert.equal(x.pedido.graduacao, 'Faixa Laranja');
  await assert.rejects(a.rpc('decidir_graduacao', { p_pedido: x.pedido.id, p_aprovar: true }), /professores/);
  await prof.rpc('decidir_graduacao', { p_pedido: x.pedido.id, p_aprovar: true });
  x = (await a.rpc('meu_contexto')).alunos[0];
  assert.equal(x.graduacao.id, 4); assert.equal(x.historico.length, 2); assert.equal(x.pedido, null);
});

test('cobrança: individual R$ 100, família R$ 80 cada em uma só mensalidade, sem duplicar', async () => {
  // Vencimento daqui a 5 dias, qualquer que seja o dia do teste.
  const [{ dia }] = await sql("select extract(day from app.hoje()+5)::int dia"); if (dia > 28) return;
  const so = await alunoAtivo(prof, 'Aluno Sozinho'), pai = await conta('Pai Família');
  await sql('update perfis set dia_vencimento=$1 where id=any($2)', [dia, [so.id, pai.id]]);
  for (const n of ['Filha Aaa', 'Filho Bbb']) {
    const id = await pai.rpc('cadastrar_aluno', { p: ficha(n, 10, { dependente: true, consentimento: true }) });
    await prof.rpc('decidir_cadastro', { p_aluno: id, p_aprovar: true, p_graduacao: 1, p_polo: 1 });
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
