import { codigoAviso, hmacHex, iguais, mp, resposta, rpc, sincronizar } from "../_shared/comum.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido." }, 405);
  const q = new URL(req.url).searchParams;
  const corpo = await req.json().catch(() => ({}));
  const id = String(q.get("data.id") ?? corpo.data?.id ?? "").toLowerCase();
  const pedido = req.headers.get("x-request-id") ?? "";
  const partes = Object.fromEntries((req.headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=", 2)));
  const texto = (id ? `id:${id};` : "") + (pedido ? `request-id:${pedido};` : "") + (partes.ts ? `ts:${partes.ts};` : "");
  // Vale a assinatura do painel do Mercado Pago ou o código que pusemos no endereço ao criar este Pix.
  const segredo = Deno.env.get("MP_WEBHOOK_SECRET");
  const assinado = !!segredo && !!partes.v1 && iguais(await hmacHex(segredo, texto), partes.v1);
  const esperado = await codigoAviso(q.get("ref") ?? "");
  const comCodigo = !!esperado && iguais(esperado, q.get("codigo") ?? "");
  if (!/^[0-9a-z-]+$/.test(id) || !(assinado || comCodigo)) return resposta({ erro: "Assinatura inválida." }, 401);

  try {
    const tipo = String(corpo.type ?? q.get("type") ?? corpo.topic ?? "");
    await rpc("registrar_evento", { p_chave: String(corpo.id ?? pedido), p_tipo: tipo, p_recurso: id });
    if (tipo === "payment") {
      return resposta({ ok: true, resultado: await sincronizar(id) });
    }
    if (tipo.includes("chargeback")) {
      const c = await mp(`/v1/chargebacks/${encodeURIComponent(id)}`);
      if (!c.ok && c.status !== 404) throw new Error(`contestação ${c.status}`);
      for (const p of c.j?.payments ?? []) await sincronizar(String(p.id ?? p));
    }
    return resposta({ ok: true });
  } catch (e) {
    console.error(e); // resposta 500 faz o Mercado Pago tentar de novo
    return resposta({ erro: "Falha ao processar." }, 500);
  }
});
