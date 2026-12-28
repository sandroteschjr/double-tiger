import { cancelarPendentes, Erro, rpc, servir, usuario } from "../_shared/comum.ts";

servir(async (req) => {
  const eu = await usuario(req);
  const { mensalidade, codigo } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/.test(mensalidade ?? "")) throw new Erro("Mensalidade inválida.");
  // O banco confere o voucher e o dono da mensalidade, com a sessão de quem chamou.
  const r = await rpc("usar_voucher", { p_mensalidade: mensalidade, p_codigo: String(codigo ?? "") }, eu.token);
  try { await cancelarPendentes(`&mensalidade_id=eq.${mensalidade}`); } catch (e) { console.error("cancelar depois", e); } // a rotina repete
  return r;
});
