import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { conta, alunoAtivo, mensalidade, mercadoPago, funcao, sql, db } from './ajuda.mjs';
const P = 7100, SEG = 'segredo-do-webhook';
const mp = await mercadoPago(P);
const env = { MP_BASE_URL: `http://127.0.0.1:${P}`, MP_ACCESS_TOKEN: 'TESTE', MP_WEBHOOK_SECRET: SEG, SEGREDO_ROTINA: 'rotina-secreta' };
const [pix, web, ges, rot, vou] = await Promise.all(['criar-pix', 'webhook-mercadopago', 'gestor-mensalidade', 'rotina', 'usar-voucher'].map((n, i) => funcao(n, P + 1 + i, env)));
after(() => { mp.fechar(); [pix, web, ges, rot, vou].forEach((f) => f.fechar()); return db.end(); });
const gestor = await conta('Gestora Pix', { gestor: true }), prof = await conta('Professor Pix', { professor: true });
const post = async (f, body, token) => { const r = await fetch(f.url, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) }); return { st: r.status, j: await r.json() }; };
const pagador = async (n, dias, v) => { const u = await alunoAtivo(prof, n); await u.rpc('salvar_cpf', { p_cpf: '52998224725' }); return { ...u, m: await mensalidade(u, dias, v) }; };
const mpId = async (g) => (await sql('select mp_id from pagamentos where id=$1', [g]))[0].mp_id;
const st = async (m) => (await sql('select status from mensalidades where id=$1', [m]))[0].status;
async function aviso(id, { segredo = SEG, evento = randomUUID(), tipo = 'payment' } = {}) {
  const req = randomUUID(), ts = String(Date.now());
  const v1 = createHmac('sha256', segredo).update(`id:${id};request-id:${req};ts:${ts};`).digest('hex');
  return (await fetch(`${web.url}/?data.id=${id}&type=${tipo}`, { method: 'POST', headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': req }, body: JSON.stringify({ id: evento, type: tipo, data: { id } }) })).status;
}

test('Pix completo: gera, reaproveita, confirma uma vez e ignora repetições', async () => {
  const u = await pagador('Paga Certo', -4);
  const a = await post(pix, { mensalidade: u.m }, u.token);
  assert.equal(a.st, 200, JSON.stringify(a.j)); assert.match(a.j.qr_code, /^00020126/); assert.equal(a.j.valor, 10000);
  assert.equal((await post(pix, { mensalidade: u.m }, u.token)).j.id, a.j.id);
  const id = await mpId(a.j.id);
  assert.equal(mp.pagos.get(id).transaction_amount, 100);
  assert.equal(await aviso(id), 200); assert.equal(await st(u.m), 'aberta', 'aviso sem pagamento não quita');
  mp.aprovar(id);
  assert.deepEqual(await Promise.all([aviso(id), aviso(id), aviso(id)]), [200, 200, 200]);
  assert.equal(await st(u.m), 'paga');
  assert.equal((await sql("select count(*)::int n from avisos where mensalidade_id=$1 and tipo='pago'", [u.m]))[0].n, 1);
  assert.equal((await u.rpc('meu_contexto')).alunos[0].situacao, 'em_dia');
  assert.equal((await post(pix, { mensalidade: u.m }, u.token)).st, 400);
});

test('toques simultâneos criam um único Pix', async () => {
  const u = await pagador('Dedo Rápido', 2), antes = mp.criados; mp.demora = 150;
  const r = await Promise.all([1, 2, 3, 4].map(() => post(pix, { mensalidade: u.m }, u.token))); mp.demora = 0;
  assert.equal(new Set(r.map((x) => x.j.qr_code)).size, 1); assert.equal(mp.criados - antes, 1);
});

test('aviso falso é recusado; outra pessoa e sessão inválida não geram Pix', async () => {
  const u = await pagador('Vítima Teste', 2), x = await pagador('Outro Pagador', 2);
  const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  mp.aprovar(id);
  assert.equal(await aviso(id, { segredo: 'errado' }), 401);
  assert.equal((await fetch(`${web.url}/?data.id=${id}`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal(await st(u.m), 'aberta');
  assert.equal((await post(pix, { mensalidade: u.m }, x.token)).st, 400);
  assert.equal((await post(pix, { mensalidade: u.m }, 'invalido')).st, 401);
  assert.equal((await post(pix, { mensalidade: u.m })).st, 401);
});

test('sem assinatura, vale só o código do próprio Pix', async () => {
  const u = await pagador('Código Próprio', 2); const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  const q = new URL(mp.pagos.get(id).notification_url).searchParams; assert.equal(q.get('ref'), g.j.id);
  mp.aprovar(id);
  const chama = async (ref, codigo) => (await fetch(`${web.url}/?${new URLSearchParams({ ref, codigo, 'data.id': id, type: 'payment' })}`, { method: 'POST', body: JSON.stringify({ id: randomUUID(), type: 'payment', data: { id } }) })).status;
  assert.equal(await chama(g.j.id, 'f'.repeat(64)), 401); assert.equal(await chama(g.j.id, ''), 401);
  assert.equal(await chama(randomUUID(), q.get('codigo')), 401); assert.equal(await chama('', ''), 401); assert.equal(await st(u.m), 'aberta');
  assert.equal(await chama(g.j.id, q.get('codigo')), 200); assert.equal(await st(u.m), 'paga');
});

test('valor diferente não quita e aparece para conferência', async () => {
  const u = await pagador('Valor Errado', 2); const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  mp.aprovar(id).transaction_amount = 1; await aviso(id);
  assert.equal(await st(u.m), 'aberta');
  assert.match((await sql('select conferir from pagamentos where id=$1', [g.j.id]))[0].conferir, /Valor/);
});

test('Pix vencido é trocado; se os dois forem pagos, o segundo vai para conferência e pode ser devolvido', async () => {
  const u = await pagador('Pagou Dobrado', 2); const a = await post(pix, { mensalidade: u.m }, u.token);
  await sql("update pagamentos set expira_em=now()-interval '1 minute' where id=$1", [a.j.id]);
  const b = await post(pix, { mensalidade: u.m }, u.token); assert.notEqual(a.j.id, b.j.id);
  const [ia, ib] = [await mpId(a.j.id), await mpId(b.j.id)];
  mp.aprovar(ia); mp.aprovar(ib); await aviso(ia); await aviso(ib);
  assert.equal(await st(u.m), 'paga');
  assert.match((await sql('select conferir from pagamentos where id=$1', [b.j.id]))[0].conferir, /repetido/);
  assert.equal((await post(ges, { id: b.j.id, acao: 'devolver' }, prof.token)).st, 403);
  assert.equal((await post(ges, { id: b.j.id, acao: 'devolver' }, gestor.token)).j.resultado, 'devolvido');
  assert.equal(await st(u.m), 'paga', 'devolver o repetido não desfaz o mês');
});

test('devolução e contestação tiram o mês de "paga"', async () => {
  const u = await pagador('Pediu Volta', 2); const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  mp.aprovar(id); await aviso(id);
  mp.pagos.get(id).status = 'charged_back'; await aviso(id); assert.equal(await st(u.m), 'contestada');
  mp.aprovar(id); await aviso(id); assert.equal(await st(u.m), 'paga');
  assert.equal((await post(ges, { id: g.j.id, acao: 'devolver' }, gestor.token)).st, 200); assert.equal(await st(u.m), 'estornada');
  await aviso(id); assert.equal(await st(u.m), 'estornada');
});

test('voucher cancela o Pix antigo e o novo sai com o valor certo', async () => {
  const u = await pagador('Usa Voucher', 2); const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  const c = await gestor.rpc('criar_voucher', { p: { valor: 3000, usos: 5 } });
  assert.equal((await post(vou, { mensalidade: u.m, codigo: c })).st, 401); assert.equal((await post(vou, { mensalidade: u.m, codigo: 'ERRADO' }, u.token)).st, 400);
  assert.equal((await post(vou, { mensalidade: u.m, codigo: c }, u.token)).j.valor, 7000); assert.equal(mp.pagos.get(id).status, 'cancelled');
  const n = await post(pix, { mensalidade: u.m }, u.token); assert.equal(n.j.valor, 7000); const idn = await mpId(n.j.id); assert.equal(mp.pagos.get(idn).transaction_amount, 70);
  mp.aprovar(idn); await aviso(idn); assert.equal(await st(u.m), 'paga');
});

test('dinheiro registrado cancela o Pix aberto; aluno e professor não registram', async () => {
  const u = await pagador('Pagou Dinheiro', 2); const g = await post(pix, { mensalidade: u.m }, u.token); const id = await mpId(g.j.id);
  for (const t of [u.token, prof.token]) assert.equal((await post(ges, { id: u.m, acao: 'dinheiro' }, t)).st, 400);
  assert.equal(await st(u.m), 'aberta');
  assert.equal((await post(ges, { id: u.m, acao: 'dinheiro' }, gestor.token)).st, 200);
  assert.equal(await st(u.m), 'paga'); assert.equal(mp.pagos.get(id).status, 'cancelled');
});

test('Mercado Pago fora do ar: erro claro, e a nova tentativa usa a mesma reserva', async () => {
  const u = await pagador('Azarado Teste', 2); mp.falhar = 1;
  const a = await post(pix, { mensalidade: u.m }, u.token); assert.equal(a.st, 502); assert.match(a.j.erro, /Tente de novo/);
  assert.equal((await post(pix, { mensalidade: u.m }, u.token)).st, 200);
  assert.equal((await sql('select count(*)::int n from pagamentos where mensalidade_id=$1', [u.m]))[0].n, 1);
});

test('aviso perdido é recuperado pela rotina, que exige segredo', async () => {
  const u = await pagador('Aviso Perdido', 2); const g = await post(pix, { mensalidade: u.m }, u.token); mp.aprovar(await mpId(g.j.id));
  assert.equal((await post(rot, {})).st, 401);
  const r = await fetch(rot.url, { method: 'POST', headers: { 'x-segredo': 'rotina-secreta' }, body: '{}' }); const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.pagamentos.falhas, 0, JSON.stringify(j)); assert.equal(await st(u.m), 'paga');
});
