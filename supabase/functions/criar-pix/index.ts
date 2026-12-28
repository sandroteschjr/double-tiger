import { aplicar, banco, codigoAviso, Erro, mp, rpc, servir, usuario } from "../_shared/comum.ts";

servir(async (req) => {
  const eu = await usuario(req);
  const { mensalidade } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/.test(mensalidade ?? "")) throw new Erro("Mensalidade inválida.");
  const g = await rpc("reservar_pix", { p_mensalidade: mensalidade, p_conta: eu.id });
  if (g.status === "pendente" && g.qr_code) return saida(g);

  const [primeiro, ...resto] = String(g.nome || "Aluno").trim().split(/\s+/);
  // A chave é o id da reserva: repetir o pedido devolve o mesmo Pix, sem criar outro.
  const r = await mp("/v1/payments", {
    method: "POST", chave: g.id,
    body: {
      transaction_amount: g.valor / 100, description: g.descricao, payment_method_id: "pix", external_reference: g.id,
      date_of_expiration: new Date(g.expira_em).toISOString().replace("Z", "+00:00"),
      notification_url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/webhook-mercadopago?source_news=webhooks&ref=${g.id}&codigo=${await codigoAviso(g.id)}`,
      payer: { email: g.email, first_name: primeiro, last_name: resto.join(" ") || undefined, identification: { type: "CPF", number: g.cpf } },
    },
  });
  const t = r.j?.point_of_interaction?.transaction_data;
  if (!r.ok || !t?.qr_code) {
    console.error("criar pix", r.status, r.j?.message, r.j?.cause);
    if (r.status >= 400 && r.status < 500 && r.status !== 409 && r.status !== 429) {
      await banco(`pagamentos?id=eq.${g.id}&status=eq.criando`, { method: "PATCH", body: { status: "cancelado" } });
    }
    throw new Erro("O Mercado Pago não gerou o Pix agora. Tente de novo em instantes.", 502);
  }
  await rpc("gravar_pix", { p_pagamento: g.id, p_mp_id: String(r.j.id), p_qr: t.qr_code, p_base64: t.qr_code_base64 });
  if (r.j.status === "approved") await aplicar(r.j);
  return saida({ ...g, qr_code: t.qr_code, qr_base64: t.qr_code_base64 });
});

const saida = (g: any) => ({ id: g.id, valor: g.valor, expira_em: g.expira_em, qr_code: g.qr_code, qr_base64: g.qr_base64 });
