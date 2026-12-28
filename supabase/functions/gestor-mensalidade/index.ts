import { banco, cancelarPendentes, Erro, mp, rpc, servir, sincronizar, usuario } from "../_shared/comum.ts";

servir(async (req) => {
  const eu = await usuario(req);
  const { id, acao, obs, valor } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/.test(id ?? "")) throw new Erro("Pedido inválido.");

  if (acao === "devolver") {
    const [p] = await banco(`perfis?id=eq.${eu.id}&select=gestor`);
    if (!p?.gestor) throw new Erro("Somente gestores podem devolver pagamentos.", 403);
    const [g] = await banco(`pagamentos?id=eq.${id}&select=id,mp_id,status`);
    if (g?.status !== "aprovado" || !g.mp_id) throw new Erro("Este pagamento não pode ser devolvido.");
    const r = await mp(`/v1/payments/${g.mp_id}/refunds`, { method: "POST", chave: `devolver-${g.id}` });
    if (!r.ok) { console.error("devolver", r.status, r.j?.message); throw new Erro("O Mercado Pago recusou a devolução. Confira o saldo da conta.", 502); }
    await banco("auditoria", { method: "POST", body: { autor_id: eu.id, acao: "devolveu Pix", alvo: g.id } });
    return { ok: true, resultado: await sincronizar(g.mp_id) };
  }

  // A permissão é conferida no banco, com a sessão de quem chamou.
  await rpc("gerir_mensalidade", { p_id: id, p_acao: acao, p_obs: obs ?? null, p_valor: valor ?? null }, eu.token);
  try { await cancelarPendentes(`&mensalidade_id=eq.${id}`); } catch (e) { console.error("cancelar depois", e); } // a rotina repete
  return { ok: true };
});
