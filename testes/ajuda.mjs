// Usa só o Supabase local. Nunca aponte para o projeto real.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const s = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
export const URL_SB = s.API_URL, ANON = s.ANON_KEY, SERVICO = s.SERVICE_ROLE_KEY;
if (!/127\.0\.0\.1|localhost/.test(URL_SB)) throw new Error('Testes só rodam no ambiente local.');
export const db = new pg.Pool({ connectionString: s.DB_URL, max: 4 });
export const sql = async (t, p) => (await db.query(t, p)).rows;
const op = { auth: { persistSession: false } };
export const admin = createClient(URL_SB, SERVICO, op);

export async function conta(nome, extra = {}) {
  const email = extra.email ?? `${randomUUID().slice(0, 8)}@teste.local`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-1', email_confirm: true, user_metadata: { nome } });
  if (error) throw error;
  const c = createClient(URL_SB, ANON, op);
  const e = await c.auth.signInWithPassword({ email, password: 'senha-teste-1' });
  if (e.error) throw e.error;
  await sql('update perfis set professor=$2, gestor=$3 where id=$1', [data.user.id, !!(extra.professor || extra.gestor), !!extra.gestor]);
  const rpc = async (n, a) => { const r = await c.rpc(n, a); if (r.error) throw new Error(r.error.message); return r.data; };
  await rpc('aceitar_termo', { p_nome: nome });
  return { id: data.user.id, email, c, rpc, token: e.data.session.access_token };
}
export const anosAtras = (n) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - n); d.setUTCDate(1); return d.toISOString().slice(0, 10); };
export const ficha = (nome, idade, x = {}) => ({ nome, nascimento: anosAtras(idade), inicio: anosAtras(1), graduacao_id: 3, polo_id: 1, telefone: '(41) 90000-0000', endereco: 'Rua Exemplo, 10, Centro, Pinhais', ...x });
export async function alunoAtivo(prof, nome, x) {
  const u = await conta(nome, x);
  const aluno = await u.rpc('cadastrar_aluno', { p: ficha(nome, 25) });
  await prof.rpc('decidir_cadastro', { p_aluno: aluno, p_aprovar: true, p_graduacao: 3, p_polo: 1 });
  return { ...u, aluno };
}
/** Cria uma mensalidade em aberto com vencimento a N dias de hoje, sem depender do dia em que o teste roda. */
export async function mensalidade(u, dias = 5, valor = 10000) {
  await sql('delete from pagamentos where mensalidade_id in (select id from mensalidades where pagador_id=$1)', [u.id]);
  await sql('delete from mensalidades where pagador_id=$1', [u.id]);
  const [m] = await sql(`insert into mensalidades (pagador_id,competencia,vencimento,valor)
    select $1, date_trunc('month', app.hoje()+$2::int)::date, app.hoje()+$2::int, $3 returning id`, [u.id, dias, valor]);
  await sql('insert into mensalidade_itens select $1,$2,competencia,valor from mensalidades where id=$1', [m.id, u.aluno]);
  return m.id;
}

/** Mercado Pago simulado: cria, consulta, cancela e devolve pagamentos. */
export async function mercadoPago(porta) {
  const pagos = new Map(), porChave = new Map(); const x = { pagos, criados: 0, falhar: 0, demora: 0 };
  const srv = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c;
    const j = b ? JSON.parse(b) : {}; const u = new URL(q.url, 'http://x');
    const fim = (st, o) => { r.writeHead(st, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (x.falhar > 0) { x.falhar--; return fim(500, { message: 'erro simulado' }); }
    if (x.demora) await new Promise((f) => setTimeout(f, x.demora));
    if (q.method === 'POST' && u.pathname === '/v1/payments') {
      const k = q.headers['x-idempotency-key'];
      if (!porChave.has(k)) {
        const id = 9000000000 + ++x.criados + (Date.now() % 1e6) * 100;
        const p = { id, status: 'pending', ...j, point_of_interaction: { transaction_data: { qr_code: `00020126PIX-TESTE-${id}`, qr_code_base64: x.png ?? 'iVBORw0KGgo=' } } };
        porChave.set(k, p); pagos.set(String(id), p);
      }
      return fim(201, porChave.get(k));
    }
    if (u.pathname === '/v1/payments/search') return fim(200, { results: [...pagos.values()].filter((p) => p.external_reference === u.searchParams.get('external_reference')) });
    const p = pagos.get(u.pathname.split('/')[3]); if (!p) return fim(404, {});
    if (q.method === 'PUT') { if (p.status === 'pending') p.status = j.status; else return fim(400, {}); }
    if (u.pathname.endsWith('/refunds')) { p.status = 'refunded'; return fim(201, { id: 1 }); }
    fim(200, p);
  }).listen(porta, '127.0.0.1');
  await new Promise((f) => srv.once('listening', f));
  x.aprovar = (id) => Object.assign(pagos.get(String(id)), { status: 'approved', date_approved: new Date().toISOString() });
  x.fechar = () => srv.close();
  return x;
}

export async function funcao(nome, porta, env = {}) {
  const f = spawn('npx', ['deno', 'run', '-A', '--node-modules-dir=none', `supabase/functions/${nome}/index.ts`], {
    env: { ...process.env, SUPABASE_URL: URL_SB, SUPABASE_SERVICE_ROLE_KEY: SERVICO, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${porta}`, NO_PROXY: '127.0.0.1,localhost', ...env },
    stdio: ['ignore', 'ignore', process.env.VERBOSO ? 'inherit' : 'ignore'], detached: true });
  const url = `http://127.0.0.1:${porta}`;
  for (let i = 0; i < 150; i++) { try { await fetch(url, { method: 'OPTIONS' }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  return { url, fechar: () => { try { process.kill(-f.pid); } catch { /* já saiu */ } } };
}
