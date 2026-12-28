// Ajudantes das funções de servidor. As chaves vivem só aqui, em variáveis de ambiente.
const env = (n: string) => Deno.env.get(n) ?? "";
const URL_SB = env("SUPABASE_URL");
const MP = env("MP_BASE_URL") || "https://api.mercadopago.com";

function chaveServidor(): string {
  if (env("SUPABASE_SERVICE_ROLE_KEY")) return env("SUPABASE_SERVICE_ROLE_KEY");
  try { return JSON.parse(env("SUPABASE_SECRET_KEYS")).default ?? ""; } catch { return ""; }
}

export class Erro extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** Envolve uma função chamada pelo aplicativo: CORS, JSON e erros em português. */
export function servir(f: (req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return resposta({ erro: "Método não permitido." }, 405);
    try {
      return resposta(await f(req));
    } catch (e) {
      if (e instanceof Erro) return resposta({ erro: e.message }, e.status);
      console.error(e);
      return resposta({ erro: "Não foi possível concluir agora. Tente de novo em instantes." }, 500);
    }
  });
}

/** Chama o banco. Sem `token`, usa a chave de servidor. */
export async function banco(caminho: string, op: { method?: string; body?: unknown; token?: string } = {}) {
  const chave = chaveServidor();
  const h: Record<string, string> = { apikey: chave, "Content-Type": "application/json", Prefer: "return=representation" };
  if (op.token) h.Authorization = op.token;
  else if (!chave.startsWith("sb_")) h.Authorization = `Bearer ${chave}`;
  const r = await fetch(`${URL_SB}/rest/v1/${caminho}`, {
    method: op.method ?? "GET", headers: h, body: op.body === undefined ? undefined : JSON.stringify(op.body),
  });
  const t = await r.text();
  const j = t ? JSON.parse(t) : null;
  if (!r.ok) {
    if (j?.code === "P0001") throw new Erro(j.message);
    throw new Error(`banco ${caminho.split("?")[0]}: ${r.status} ${t.slice(0, 300)}`);
  }
  return j;
}
export const rpc = (nome: string, body: unknown, token?: string) => banco(`rpc/${nome}`, { method: "POST", body, token });

/** Confere a sessão com o serviço de login e devolve quem está chamando. */
export async function usuario(req: Request): Promise<{ id: string; token: string }> {
  const token = req.headers.get("authorization") ?? "";
  if (!token) throw new Erro("Entre na sua conta.", 401);
  const r = await fetch(`${URL_SB}/auth/v1/user`, { headers: { Authorization: token, apikey: chaveServidor() } });
  if (!r.ok) { await r.body?.cancel(); throw new Erro("Sua sessão expirou. Entre de novo.", 401); }
  return { id: (await r.json()).id, token };
}

export async function mp(caminho: string, op: { method?: string; body?: unknown; chave?: string } = {}) {
  const token = env("MP_ACCESS_TOKEN");
  if (!token) throw new Erro("O pagamento ainda não foi configurado. Fale com seu professor.", 503);
  const h: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (op.chave) h["X-Idempotency-Key"] = op.chave;
  const r = await fetch(`${MP}${caminho}`, {
    method: op.method ?? "GET", headers: h, body: op.body ? JSON.stringify(op.body) : undefined, signal: AbortSignal.timeout(15000),
  });
  const t = await r.text();
  let j: any = null;
  try { j = t ? JSON.parse(t) : null; } catch { /* resposta que não é JSON */ }
  return { ok: r.ok, status: r.status, j };
}

/** Consulta o pagamento na origem e aplica o estado. Nunca confia no conteúdo do aviso. */
export async function sincronizar(mpId: string): Promise<string> {
  const r = await mp(`/v1/payments/${encodeURIComponent(mpId)}`);
  if (r.status === 404) return "desconhecido";
  if (!r.ok) throw new Error(`Mercado Pago ${r.status} ao consultar pagamento`);
  return aplicar(r.j);
}
export function aplicar(p: any): Promise<string> | string {
  if (!/^[0-9a-f-]{36}$/.test(p.external_reference ?? "")) return "desconhecido";
  return rpc("aplicar_pagamento", {
    p_pagamento: p.external_reference, p_mp_id: String(p.id), p_status: p.status,
    p_valor: Math.round(p.transaction_amount * 100), p_pago_em: p.date_approved ?? null,
  });
}

/** Cancela no Mercado Pago os Pix que deixaram de valer. */
export async function cancelarPendentes(filtro = ""): Promise<number> {
  const lista = await banco(`pagamentos?status=eq.a_cancelar&select=id,mp_id&limit=50${filtro}`);
  let n = 0;
  for (const g of lista) {
    let id = g.mp_id;
    if (!id) { // a criação pode ter chegado lá sem termos recebido a resposta
      const b = await mp(`/v1/payments/search?external_reference=${g.id}`);
      if (!b.ok) continue;
      id = b.j.results?.[0]?.id;
      if (!id) { await banco(`pagamentos?id=eq.${g.id}`, { method: "PATCH", body: { status: "cancelado" } }); n++; continue; }
    }
    await mp(`/v1/payments/${id}`, { method: "PUT", body: { status: "cancelled" }, chave: `cancelar-${g.id}` });
    await sincronizar(String(id)); // se já foi pago, isto registra o pagamento em vez de cancelar
    n++;
  }
  return n;
}

export async function hmacHex(segredo: string, texto: string): Promise<string> {
  const e = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", e.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", k, e.encode(texto)));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
/** Código que só o servidor sabe gerar, diferente para cada Pix. Vazio se não houver segredo. */
export async function codigoAviso(pagamento: string): Promise<string> {
  const s = env("SEGREDO_ROTINA");
  return s && /^[0-9a-f-]{36}$/.test(pagamento) ? await hmacHex(s, `aviso:${pagamento}`) : "";
}
export function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
