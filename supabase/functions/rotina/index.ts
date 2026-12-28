import nodemailer from "npm:nodemailer@7.0.13";
import { aplicar, banco, cancelarPendentes, Erro, iguais, mp, rpc, servir, sincronizar } from "../_shared/comum.ts";

const env = (n: string) => Deno.env.get(n) ?? "";

/** Executa em grupos pequenos; uma falha não impede as demais. */
async function emGrupos<T>(lista: T[], n: number, f: (x: T) => Promise<unknown>) {
  let falhas = 0;
  for (let i = 0; i < lista.length; i += n) {
    const r = await Promise.allSettled(lista.slice(i, i + n).map(f));
    for (const x of r) if (x.status === "rejected") { falhas++; console.error(x.reason); }
  }
  return falhas;
}

async function conferirPagamentos() {
  if (!env("MP_ACCESS_TOKEN")) return "Mercado Pago não configurado";
  const meios = await mp("/v1/payment_methods");
  if (meios.status === 401 || meios.status === 403) return `Mercado Pago recusou o Access Token (${meios.status})`;
  const pix = Array.isArray(meios.j) ? meios.j.find((x: any) => x.id === "pix")?.status ?? "ausente" : `sem resposta (${meios.status})`;
  const dias = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
  const cancelados = await cancelarPendentes();
  const abertos = await banco(`pagamentos?status=in.(criando,pendente,expirado)&criado_em=gt.${dias(5)}&select=id,mp_id&limit=300`);
  // Devoluções e contestações dos últimos 90 dias: uma vez por dia basta.
  const antigos = new Date().getUTCHours() === 11
    ? await banco(`pagamentos?status=in.(aprovado,contestado)&pago_em=gt.${dias(90)}&select=id,mp_id&limit=600`) : [];
  const falhas = await emGrupos([...abertos, ...antigos], 6, async (g: any) => {
    if (g.mp_id) return sincronizar(g.mp_id);
    const b = await mp(`/v1/payments/search?external_reference=${g.id}`);
    if (b.ok && b.j.results?.[0]) return aplicar(b.j.results[0]);
  });
  return { pix, producao: env("MP_ACCESS_TOKEN").startsWith("APP_USR-"), conferidos: abertos.length + antigos.length, cancelados, falhas };
}

const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

async function enviarEmails() {
  if (!env("SMTP_HOST")) return "E-mail não configurado";
  const site = env("APP_URL").replace(/\/$/, "");
  const fila = await banco("fila_emails?enviado_em=is.null&tentativas=lt.5&order=id&limit=60&select=*,mensalidades(status)");
  const porta = Number(env("SMTP_PORT") || 465);
  const carteiro = nodemailer.createTransport({
    host: env("SMTP_HOST"), port: porta, secure: porta === 465, pool: true, maxConnections: 2,
    auth: env("SMTP_USER") ? { user: env("SMTP_USER"), pass: env("SMTP_PASS") } : undefined,
  });
  let enviados = 0;
  const falhas = await emGrupos(fila, 2, async (m: any) => {
    const marcar = (body: unknown) => banco(`fila_emails?id=eq.${m.id}`, { method: "PATCH", body });
    // Quem já pagou não recebe lembrete atrasado na fila.
    if (m.mensalidades && m.mensalidades.status !== "aberta") return marcar({ tentativas: 9, erro: "dispensado" });
    try {
      await carteiro.sendMail({
        from: `"Double Tiger" <${env("SMTP_FROM") || env("SMTP_USER")}>`, to: m.para, subject: m.assunto,
        text: `${m.corpo}\n\n${site}\n\nDouble Tiger`,
        html: `<div style="background:#241f21;padding:32px 16px;font-family:Arial,sans-serif"><div style="max-width:460px;margin:auto;color:#fff;font-size:16px;line-height:1.5">
<p style="color:#e97a25;font-weight:bold;font-size:20px;margin:0 0 20px">DOUBLE TIGER</p><p>${escapar(m.corpo).replace(/\n/g, "<br>")}</p>
<p style="margin-top:28px"><a href="${escapar(site)}" style="background:#e97a25;color:#241f21;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Abrir o aplicativo</a></p></div></div>`,
      });
    } catch (e) {
      await marcar({ tentativas: m.tentativas + 1, erro: String(e).slice(0, 300) });
      throw e;
    }
    await marcar({ enviado_em: new Date().toISOString(), tentativas: m.tentativas + 1, erro: null });
    enviados++;
  });
  carteiro.close();
  return { enviados, falhas };
}

servir(async (req) => {
  const s = env("SEGREDO_ROTINA");
  if (!s || !iguais(s, req.headers.get("x-segredo") ?? "")) throw new Erro("Não autorizado.", 401);
  const tentar = async (f: () => Promise<unknown>) => { try { return await f(); } catch (e) { console.error(e); return "falhou"; } };
  // Primeiro confere pagamentos, para não cobrar quem acabou de pagar.
  const pagamentos = await tentar(conferirPagamentos);
  const mensalidades = await tentar(() => rpc("rotina_diaria", {}));
  const emails = await tentar(enviarEmails);
  return { pagamentos, mensalidades, emails };
});
