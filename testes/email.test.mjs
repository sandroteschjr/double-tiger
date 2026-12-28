import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
import { conta, alunoAtivo, mensalidade, mercadoPago, funcao, sql, db } from './ajuda.mjs';
const ip = execFileSync('docker', ['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', 'supabase_inbucket_double-tiger'], { encoding: 'utf8' }).trim();
const mp = await mercadoPago(7300);
const rot = await funcao('rotina', 7301, { MP_BASE_URL: 'http://127.0.0.1:7300', MP_ACCESS_TOKEN: 'T', SEGREDO_ROTINA: 'x', SMTP_HOST: ip, SMTP_PORT: '1025', SMTP_FROM: 'equipe@teste.local', APP_URL: 'https://exemplo.test' });
after(() => { mp.fechar(); rot.fechar(); return db.end(); });
const rodar = async () => (await fetch(rot.url, { method: 'POST', headers: { 'x-segredo': 'x' }, body: '{}' })).json();
const caixa = async (e) => (await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${e}`)).json()).messages;
test('lembrete chega uma vez, e quem pagou não recebe', async () => {
  await sql('delete from fila_emails');
  const prof = await conta('Professor E', { professor: true }), a = await alunoAtivo(prof, 'Ana Lembrada'), b = await alunoAtivo(prof, 'Bia Pagou');
  await mensalidade(a, 0); const mb = await mensalidade(b, 0);
  await sql('select public.rotina_diaria()'); await sql("update mensalidades set status='paga',forma='dinheiro',paga_em=now() where id=$1", [mb]);
  const r = await rodar(); assert.equal(r.emails.falhas, 0, JSON.stringify(r)); await rodar();
  const m = await caixa(a.email); assert.equal(m.length, 1); assert.equal(m[0].Subject, 'Sua mensalidade vence hoje'); assert.equal((await caixa(b.email)).length, 0);
});
