// Percorre o aplicativo num celular simulado. Requer: supabase start, npm run build e npm run servir.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import { mkdirSync } from 'node:fs'; import { createHmac } from 'node:crypto'; import { deflateSync } from 'node:zlib';
import { conta, alunoAtivo, mensalidade, mercadoPago, funcao, sql, db } from './ajuda.mjs';
const require = createRequire(import.meta.url); const { chromium, devices } = require('playwright');
const SAIDA = 'testes/saida'; mkdirSync(SAIDA, { recursive: true }); const B = 'http://127.0.0.1:3000', P = 7200;
const mp = await mercadoPago(P); mp.png = (await import('node:fs')).readFileSync('public/icone-192.png').toString('base64'); const env = { MP_BASE_URL: `http://127.0.0.1:${P}`, MP_ACCESS_TOKEN: 'T', MP_WEBHOOK_SECRET: 's' };
const fs = Object.fromEntries(await Promise.all(['criar-pix', 'gestor-mensalidade', 'webhook-mercadopago', 'usar-voucher'].map(async (n, i) => [n, await funcao(n, P + 1 + i, env)])));
const nav = await chromium.launch(); const erros = [];
async function celular(nome) {
  const c = await nav.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await c.route('**/functions/v1/*', async (r) => { const q = r.request(); const f = fs[q.url().split('/').pop()]; const x = await fetch(f.url, { method: q.method(), headers: { authorization: q.headers().authorization ?? '' }, body: q.method() === 'POST' ? q.postData() : undefined }); await r.fulfill({ status: x.status, headers: Object.fromEntries(x.headers), body: await x.text() }); });
  const p = await c.newPage(); p.setDefaultTimeout(12000);
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET|status of 400|Failed to fetch/.test(m.text())) erros.push(`${nome}: ${m.text()}`); }); p.on('pageerror', (e) => erros.push(`${nome}: ${e.message}`));
  p.foto = async (n) => { await p.waitForTimeout(250); const l = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(l <= 0, `${n}: rolagem lateral de ${l}px`); await p.screenshot({ path: `${SAIDA}/${n}.png` }); };
  p.entrar = async (u) => { await p.goto(B + '/entrar/'); await p.getByLabel('E-mail').fill(u.email); await p.getByLabel('Senha').fill('senha-teste-1'); await p.getByRole('button', { name: 'Entrar', exact: true }).click(); await p.locator('.abas').waitFor(); };
  return p;
}
const codigo = async (email) => { for (let i = 0; i < 30; i++) { const j = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${email}`)).json(); if (j.messages?.length) { const m = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${j.messages[0].ID}`)).json(); return m.HTML.match(/\b\d{6}\b/)[0]; } await new Promise((r) => setTimeout(r, 300)); } throw new Error('e-mail não chegou'); };
const passo = (t) => console.log('ok', t);
try {
  const gestor = await conta('Carla Gestora', { gestor: true });
  // 1. Aluno cria conta, confirma por código, aceita o termo e se cadastra
  const a = await celular('aluno'); const mail = `aluno${Date.now()}@teste.local`;
  await a.goto(B); await a.getByRole('heading', { name: 'Entrar' }).waitFor(); await a.foto('01-entrar');
  await a.getByRole('button', { name: 'Criar conta' }).click(); await a.getByLabel('E-mail').fill(mail); await a.getByLabel('Crie uma senha').fill('senha-teste-1'); await a.getByRole('button', { name: 'Criar conta' }).click();
  await a.getByLabel('Código de 6 números').fill(await codigo(mail)); await a.getByRole('button', { name: 'Confirmar' }).click();
  await a.getByLabel('Seu nome completo').fill('Rafael Exemplo da Silva'); await a.getByRole('checkbox').check(); await a.getByRole('button', { name: 'Continuar' }).click();
  await a.getByRole('button', { name: 'Eu vou treinar' }).click(); await a.getByLabel('Nascimento').fill('1998-03-14'); await a.getByLabel('Início no Hapkido').fill('2022-02-01');
  await a.getByLabel('Telefone com DDD').fill('(41) 90000-0000'); await a.getByLabel('Endereço').fill('Rua Exemplo, 10, Centro, Pinhais'); await a.getByLabel('Local de treino').selectOption({ label: 'CTDT Pinhais' }); await a.getByLabel('Graduação atual').selectOption({ label: 'Faixa Verde' }); await a.foto('02-cadastro');
  await a.getByRole('button', { name: 'Enviar cadastro' }).click(); await a.getByText('Mensalidade em atraso').waitFor(); await a.locator('.faixa[aria-label="Faixa Verde"]').waitFor(); await a.getByRole('link', { name: 'Pagamento' }).click(); await a.getByText('Em atraso. Venceu').waitFor(); await a.getByText('R$ 100,00').waitFor(); await a.foto('02b-primeira-mensalidade'); passo('cadastro sem aprovação e mensalidade já visível');
  // 2. Gestora vê o painel e cria um voucher
  const g = await celular('gestora'); await g.entrar(gestor); await g.getByRole('link', { name: 'Painel' }).click(); await g.getByRole('heading', { name: 'Vouchers' }).waitFor(); await g.foto('03-painel');
  await g.goto(B + '/painel/vouchers/'); await g.getByRole('button', { name: 'Criar voucher' }).click(); await g.getByLabel('Tipo').selectOption('valor'); await g.getByLabel('Desconto (R$)').fill('20,00'); await g.foto('04-voucher-novo'); await g.locator('dialog').getByRole('button', { name: 'Criar voucher' }).click(); await g.getByRole('heading', { name: 'Voucher criado' }).waitFor(); const cod = await g.locator('.voucher').innerText(); await g.foto('04-voucher-criado'); passo('voucher criado');
  // 3. Carteirinha com foto e atraso
  const [{ id, conta_id }] = await sql('select id,conta_id from alunos a where conta_id=(select id from auth.users where email=$1)', [mail]);
  const m = await mensalidade({ id: conta_id, aluno: id }, -4); await a.goto(B); await a.getByText('Mensalidade em atraso').waitFor(); 
  await a.locator('.trocar-foto input').setInputFiles('public/icone-512.png'); await a.getByText('Trocar foto').waitFor(); await a.getByRole('button', { name: 'Editar dados' }).click(); await a.getByLabel('Telefone').fill('(41) 90000-0000'); await a.getByRole('button', { name: 'Salvar' }).click();
  await a.locator('img.foto').waitFor(); await a.foto('05-carteirinha-atraso');
  await a.getByRole('button', { name: 'Mudar graduação' }).click(); await a.locator('dialog select').selectOption({ label: 'Faixa Azul' }); await a.getByRole('button', { name: 'Salvar graduação' }).click(); await a.locator('.faixa[aria-label="Faixa Azul"]').waitFor(); passo('carteirinha, foto e graduação na hora');
  // 4. Pix
  await a.getByRole('link', { name: 'Pagar agora' }).click(); await a.getByRole('button', { name: 'Tenho um voucher' }).click(); await a.getByLabel('Código do voucher').fill('ERRADO1'); await a.getByRole('button', { name: 'Aplicar voucher' }).click(); await a.getByText('Voucher inválido').waitFor(); await a.getByLabel('Código do voucher').fill(cod); await a.getByRole('button', { name: 'Aplicar voucher' }).click(); await a.getByRole('heading', { name: 'Voucher aplicado' }).waitFor(); await a.foto('06-voucher'); await a.getByRole('button', { name: 'Concluir' }).click(); await a.getByText('R$ 80,00').waitFor(); passo('voucher usado'); await a.getByRole('button', { name: 'Pagar com Pix' }).waitFor(); await a.foto('06-pagamento'); await a.getByRole('button', { name: 'Pagar com Pix' }).click();
  await a.getByLabel('CPF de quem paga').fill('111.111.111-11'); await a.getByRole('button', { name: 'Continuar' }).click(); await a.getByText('CPF inválido').waitFor(); await a.getByLabel('CPF de quem paga').fill('529.982.247-25'); await a.getByRole('button', { name: 'Continuar' }).click();
  await a.getByRole('button', { name: 'Copiar código Pix' }).waitFor(); await a.foto('07-pix');
  const [{ mp_id }] = await sql('select mp_id from pagamentos where mensalidade_id=$1', [m]); mp.aprovar(mp_id);
  const v1 = createHmac('sha256', 's').update(`id:${mp_id};request-id:r;ts:1;`).digest('hex'); assert.equal((await fetch(`${fs['webhook-mercadopago'].url}/?data.id=${mp_id}&type=payment`, { method: 'POST', headers: { 'x-signature': `ts=1,v1=${v1}`, 'x-request-id': 'r' }, body: '{"type":"payment","id":"e' + Date.now() + '"}' })).status, 200);
  await a.getByText('Pagamento confirmado').first().waitFor(); await a.foto('08-confirmado'); await a.getByRole('button', { name: 'Concluir' }).click(); await a.getByText('Nenhuma mensalidade em aberto').waitFor(); passo('Pix confirmado na tela, sozinho');
  // 5. Treinos, notícias
  await a.getByRole('link', { name: 'Treinos' }).click(); await a.getByText('CTDT Pinhais').waitFor(); assert.equal(await a.locator('article.polo').count(), 10); await a.foto('09-treinos');
  await g.goto(B + '/noticias/'); await g.getByRole('button', { name: 'Publicar notícia' }).click(); await g.getByLabel('Título').fill('Notícia de teste'); await g.getByLabel('Texto').fill('Texto de exemplo, criado só para testar esta tela.'); await g.getByLabel(/Imagem/).setInputFiles('logo.png'); await g.getByRole('button', { name: 'Publicar', exact: true }).click(); await g.locator('dialog').waitFor({ state: 'detached' });
  await a.getByRole('link', { name: 'Notícias' }).click(); await a.getByText('Notícia de teste').first().waitFor(); await a.locator('img.imagem').first().waitFor(); await a.foto('10-noticias'); passo('treinos e notícias');
  // 6. Painel: graduação, alunos, mensalidades, ajustes, locais
  const dev = await alunoAtivo(gestor, 'Marina Devedora Exemplo'); await mensalidade(dev, -4);
  await g.goto(B + '/painel/alunos/'); await g.getByLabel('Buscar por nome').fill('marina'); await g.getByRole('button', { name: /Marina Devedora/ }).last().waitFor(); await g.foto('11-alunos'); await g.getByRole('button', { name: /Marina Devedora/ }).last().click(); await g.getByRole('article', { name: 'Carteirinha de Marina Devedora Exemplo' }).waitFor(); await g.getByText('Rua Exemplo, 10').waitFor(); await g.foto('12-aluno-ficha'); await g.getByRole('button', { name: 'Editar dados e cobrança' }).click(); await g.getByRole('heading', { name: 'Cobrança' }).waitFor(); await g.foto('12b-aluno-editar');
  await g.goto(B + '/painel/pagamentos/'); await g.locator('.numeros').waitFor(); await g.foto('13-mensalidades'); g.on('dialog', (x) => x.accept()); await g.getByRole('button', { name: /Marina Devedora/ }).last().click(); await g.getByRole('button', { name: 'Recebi em dinheiro' }).click(); await g.locator('dialog').waitFor({ state: 'detached' });
  assert.equal((await sql("select status from mensalidades where pagador_id=$1", [dev.id]))[0].status, 'paga');
  for (const [r, t, n] of [['locais', 'Locais e horários', '14-locais'], ['ajustes', 'Professores e gestores', '15-ajustes']]) { await g.goto(`${B}/painel/${r}/`); await g.getByRole('heading', { name: t }).waitFor(); await g.foto(n); } passo('painel e dinheiro');
  // 7. Menor: responsável autoriza; menor não vê valores
  const mae = await conta('Helena Exemplo'), filho = await conta('Theo Exemplo');
  await filho.rpc('cadastrar_aluno', { p: { nome: 'Theo Exemplo', nascimento: '2015-05-05', inicio: '2024-01-10', graduacao_id: 2, polo_id: 3, telefone: '41900000000', endereco: 'Rua Exemplo, 20', responsavel_email: mae.email } });
  const h = await celular('responsável'); await h.entrar(mae); await h.getByRole('heading', { name: 'Autorizar Theo Exemplo?' }).waitFor(); await h.foto('16-autorizar'); await h.getByRole('button', { name: 'Autorizar' }).click(); await h.getByText('Mensalidade em atraso').waitFor();
  const t = await celular('menor'); await t.entrar(filho); await t.getByRole('link', { name: 'Pagamento' }).click(); await t.getByText('feito pelo seu responsável').waitFor(); assert.ok(!(await t.locator('main').innerText()).includes('R$')); await t.foto('17-menor-pagamento'); passo('responsável e menor');
  // 8. Sem internet
  await a.goto(B); await a.getByText('Faixa Azul').first().waitFor(); await a.foto('18-carteirinha'); await a.evaluate(() => navigator.serviceWorker.ready); await a.reload(); await a.locator('img.foto').waitFor(); await a.context().setOffline(true);
  await a.reload(); await a.getByText('Sem internet. Dados de').waitFor(); await a.locator('img.foto').waitFor(); assert.ok((await a.locator('main').innerText()).includes('Rafael')); await a.foto('19-sem-internet');
  await a.getByRole('link', { name: 'Treinos' }).click(); await a.getByText('CTDT Pinhais').waitFor(); await a.getByRole('link', { name: 'Pagamento' }).click(); await a.getByText('Conecte-se à internet').waitFor(); await a.context().setOffline(false); passo('sem internet');
  // 9. Sair apaga a cópia local; recuperar senha
  await a.goto(B + '/conta/'); await a.getByText('Pagamento confirmado').waitFor(); await a.foto('20-conta'); a.on('dialog', (x) => x.accept()); await a.getByRole('button', { name: 'Sair da conta' }).click(); await a.getByRole('heading', { name: 'Entrar' }).waitFor();
  assert.deepEqual(await a.evaluate(async () => [Object.keys(localStorage).filter((k) => k.startsWith('dt:')).length, (await caches.keys()).includes('fotos-locais')]), [0, false]);
  await fetch('http://127.0.0.1:54324/api/v1/messages', { method: 'DELETE' });
  await a.getByRole('button', { name: 'Esqueci minha senha' }).click(); await a.getByLabel('E-mail').fill(mail); await a.getByRole('button', { name: 'Enviar código' }).click(); await a.getByLabel('Código de 6 números').fill(await codigo(mail)); await a.getByLabel('Nova senha').fill('outra-senha-22'); await a.getByRole('button', { name: 'Salvar nova senha' }).click(); await a.getByText('Rafael Exemplo da Silva').first().waitFor(); passo('sair e recuperar senha');
  // 10. Tela pequena
  await a.setViewportSize({ width: 320, height: 640 }); for (const r of ['/', '/pagamento/', '/treinos/']) { await a.goto(B + r); await a.locator('.tela h1').first().waitFor(); await a.foto('pequena' + r.replaceAll('/', '-')); } passo('tela de 320 px');
  assert.deepEqual(erros, []); console.log('TUDO CERTO');
} catch (e) { console.log('FALHOU', e.message.slice(0, 900)); let i = 0; for (const c of nav.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SAIDA}/falha-${i++}.png` }).catch(() => {}); console.log(erros); process.exitCode = 1; }
finally { await nav.close(); mp.fechar(); Object.values(fs).forEach((f) => f.fechar()); await db.end(); }
