'use client';
import { useEffect, useState } from 'react';
import { FORMA, data, dataHora, funcao, hoje, mes, reais, rpc, sb, tabela } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Campo, Carregando, ErroTela, Folha, Formulario, Selo, Vazio, useDados } from '@/ui/pecas';
type M = { id: string; competencia: string; vencimento: string; valor: number; status: string; forma: string | null; paga_em: string | null; desconto: number; mensalidade_itens: { alunos: { nome: string } | null }[] };
export default function Pagamento() {
  const { ctx, atualizar: ctxNovo, offline } = useCtx(); const [pagar, setP] = useState<M | null>(null); const [vou, setV] = useState<M | null>(null);
  const { d, erro, atualizar } = useDados(() => tabela<M[]>(sb.from('mensalidades').select('id,competencia,vencimento,valor,status,forma,paga_em,desconto,mensalidade_itens(alunos(nome))').eq('pagador_id', ctx.perfil.id).order('competencia', { ascending: false }).limit(60)));
  const outro = ctx.alunos.find((a) => a.meu && !a.pagador_sou_eu), pago = ctx.alunos.some((a) => a.pagador_sou_eu);
  if (!pago && !d?.length && (outro || ctx.alunos.some((a) => a.status === 'aguardando_responsavel'))) return <><h1>Pagamento</h1><Vazio><p>O pagamento é feito {outro?.menor === false ? `por ${outro.responsavel_nome}` : 'pelo seu responsável'}.</p></Vazio></>;
  if (offline) return <><h1>Pagamento</h1><Vazio>Conecte-se à internet para ver e pagar suas mensalidades.</Vazio></>;
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  const abertas = d.filter((m) => m.status === 'aberta').reverse(), resto = d.filter((m) => m.status !== 'aberta');
  const nomes = (m: M) => m.mensalidade_itens.map((i) => i.alunos?.nome.split(' ')[0]).filter(Boolean).join(', ');
  return <><h1>Pagamento</h1>
    {abertas.map((m) => { const atraso = m.vencimento < hoje(); return <section key={m.id} className="mensal"><div><h2>{mes(m.competencia)}</h2><p>{nomes(m)}</p></div><div className="valor">{reais(m.valor)}</div>{m.desconto > 0 && <p>Desconto de {reais(m.desconto)} já aplicado.</p>}<p><b>{atraso ? 'Em atraso. Venceu' : 'Vence'} em {data(m.vencimento)}</b></p><button className="botao" onClick={() => setP(m)}>Pagar com Pix</button>{!m.desconto && <button className="botao fraco" onClick={() => setV(m)}>Tenho um voucher</button>}</section>; })}
    {!abertas.length && <section className="mensal ok"><h2>Nenhuma mensalidade em aberto</h2><p className="fraco-t">{pago ? 'A próxima aparece aqui 10 dias antes do vencimento.' : 'As mensalidades aparecem depois que o cadastro estiver ativo.'}</p></section>}
    {resto.length > 0 && <section style={{ display: 'grid', gap: 12 }}><h2>Histórico</h2><ul className="lista">{resto.map((m) => <li key={m.id}><div className="linha"><b>{mes(m.competencia)}</b><b>{reais(m.valor)}</b></div><div className="linha"><span className="fraco-t">{m.paga_em ? `Pago em ${data(m.paga_em)}, ${FORMA[m.forma!]}` : `Vencimento ${data(m.vencimento)}`}</span><Selo s={m.status} /></div></li>)}</ul></section>}
    {vou && <Voucher m={vou} fechar={() => { setV(null); atualizar(); ctxNovo(); }} />}
    {pagar && <Pix m={pagar} fechar={() => { setP(null); atualizar(); ctxNovo(); }} />}</>;
}
function Voucher({ m, fechar }: { m: M; fechar: () => void }) {
  const [r, setR] = useState<{ isento: boolean; desconto: number; valor: number } | null>(null);
  return <Folha titulo={r ? 'Voucher aplicado' : 'Usar voucher'} fechar={fechar}>{r ? <div className="pix" role="status"><p>{r.isento ? <>Sua mensalidade de {mes(m.competencia).toLowerCase()} está isenta. Não precisa pagar nada.</> : <>Desconto de {reais(r.desconto)}. Agora a mensalidade é <b>{reais(r.valor)}</b>.</>}</p><button className="botao" onClick={fechar}>Concluir</button></div>
    : <Formulario botao="Aplicar voucher" enviar={async (f) => setR(await funcao('usar-voucher', { mensalidade: m.id, codigo: f.codigo }))}><p>{mes(m.competencia)}: {reais(m.valor)}</p><Campo rotulo="Código do voucher" name="codigo" autoCapitalize="characters" autoComplete="off" maxLength={30} required /></Formulario>}</Folha>;
}
type G = { qr_code: string; qr_base64: string; expira_em: string; valor: number };
function Pix({ m, fechar }: { m: M; fechar: () => void }) {
  const { ctx } = useCtx(); const [cpf, setCpf] = useState(ctx.perfil.tem_cpf); const [g, setG] = useState<G | null>(null); const [erro, setE] = useState(''); const [copiado, setC] = useState(false); const [pago, setPago] = useState(false);
  const gerar = () => { setE(''); setG(null); return funcao<G>('criar-pix', { mensalidade: m.id }).then(setG).catch((e) => setE(e.message)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (cpf) gerar(); }, [cpf]);
  useEffect(() => { if (!g || pago) return; const olhar = async () => { const { data: x } = await sb.from('mensalidades').select('status').eq('id', m.id).maybeSingle(); if (x?.status === 'paga') setPago(true); }; const t = setInterval(olhar, 4000); return () => clearInterval(t); }, [g, pago, m.id]);
  return <Folha titulo={pago ? 'Pagamento confirmado' : 'Pagar com Pix'} fechar={fechar}>
    {pago ? <div className="pix" role="status"><p>Recebemos {reais(m.valor)} referente a {mes(m.competencia).toLowerCase()}. Obrigado!</p><button className="botao" onClick={fechar}>Concluir</button></div>
      : !cpf ? <Formulario botao="Continuar" enviar={async (f) => { await rpc('salvar_cpf', { p_cpf: f.cpf }); setCpf(true); }}><Campo rotulo="CPF de quem paga" name="cpf" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" dica="O Mercado Pago usa o CPF para gerar o Pix. Pedimos só uma vez." required /></Formulario>
      : erro ? <ErroTela erro={erro} tentar={gerar} /> : !g ? <p className="vazio" role="status">Gerando seu Pix…</p>
      : <div className="pix"><p>Pague <b>{reais(g.valor)}</b> no aplicativo do seu banco. Copie o código ou leia o QR Code.</p>
        <button className="botao" onClick={async () => { try { await navigator.clipboard.writeText(g.qr_code); setC(true); setTimeout(() => setC(false), 3000); } catch { setC(false); window.prompt('Copie o código:', g.qr_code); } }}>{copiado ? 'Código copiado' : 'Copiar código Pix'}</button>
        {g.qr_base64 && <img src={`data:image/png;base64,${g.qr_base64}`} alt="QR Code do Pix" />}<code>{g.qr_code}</code><p className="fraco-t">Válido até {dataHora(g.expira_em)}. Esta tela muda sozinha quando o pagamento for confirmado.</p></div>}</Folha>;
}
