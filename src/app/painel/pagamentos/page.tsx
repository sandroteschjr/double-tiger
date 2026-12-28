'use client';
import { useState } from 'react';
import { FORMA, centavos, data, emReais, funcao, hoje, listas, mes, reais, rpc } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Acao, Campo, Carregando, ErroTela, Escolha, Folha, Formulario, Selo, Vazio, useDados } from '@/ui/pecas';
type P = { id: string; status: string; valor: number; conferir: string | null; pago_em: string | null; atual: boolean };
type M = { id: string; pagador: string; pagador_email: string; competencia: string; vencimento: string; valor: number; status: string; atrasada: boolean; forma: string | null; paga_em: string | null; observacao: string | null; alunos: string[]; pagamentos: P[] };
const est = (m: M) => m.atrasada ? 'em_atraso' : m.status;
export default function Pagamentos() {
  const { ctx } = useCtx(); const [m, setM] = useState(hoje().slice(0, 7)); const [polo, setP] = useState(''); const [fil, setF] = useState('atrasadas'); const [ver, setV] = useState<string | null>(null);
  const l = useDados(listas); const { d, erro, atualizar } = useDados(() => rpc<{ recebido: { pix: number; dinheiro: number }; mensalidades: M[] }>('painel_pagamentos', { p_mes: m + '-01', p_polo: polo ? +polo : null }), [m, polo]);
  const grupos: [string, string, (x: M) => boolean][] = [['atrasadas', 'Em atraso', (x) => x.atrasada], ['abertas', 'A vencer', (x) => x.status === 'aberta' && !x.atrasada], ['pagas', 'Pagas', (x) => x.status === 'paga'], ['conferir', 'Conferir', (x) => x.pagamentos.some((p) => p.conferir) || ['contestada', 'estornada'].includes(x.status)], ['todas', 'Todas', () => true]];
  const v = d?.mensalidades.filter(grupos.find((g) => g[0] === fil)![2]) ?? []; const sel = d?.mensalidades.find((x) => x.id === ver);
  return <><h1>Mensalidades</h1><div className="dupla"><Campo rotulo="Mês" type="month" value={m} onChange={(e) => e.target.value && setM(e.target.value)} /><Escolha rotulo="Local" value={polo} onChange={(e) => setP(e.target.value)}><option value="">Todos</option>{l.d?.polos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Escolha></div>
    {erro ? <ErroTela erro={erro} tentar={atualizar} /> : !d ? <Carregando /> : <><dl className="numeros caixa"><div><dt>Recebido no mês</dt><dd>{reais(d.recebido.pix + d.recebido.dinheiro)}</dd></div><div><dt>Pix</dt><dd>{reais(d.recebido.pix)}</dd></div><div><dt>Dinheiro</dt><dd>{reais(d.recebido.dinheiro)}</dd></div></dl>
      <div className="fichas" role="group" aria-label="Filtro">{grupos.map(([k, t, f]) => <button key={k} aria-pressed={fil === k} onClick={() => setF(k)}>{t} ({d.mensalidades.filter(f).length})</button>)}</div>
      {!v.length ? <Vazio>Nenhuma mensalidade aqui.</Vazio> : <ul className="lista toque">{v.map((x) => <li key={x.id}><button onClick={() => setV(x.id)}><span className="linha"><b>{x.pagador}</b><b>{reais(x.valor)}</b></span><span className="linha"><span className="fraco-t">{x.alunos?.join(', ')}</span><Selo s={est(x)} /></span><span className="fraco-t">{mes(x.competencia)}, vence {data(x.vencimento)}</span></button></li>)}</ul>}</>}
    {sel && <Detalhe m={sel} gestor={ctx.perfil.gestor} fechar={() => setV(null)} feito={async () => { setV(null); await atualizar(); }} />}</>;
}
function Detalhe({ m, gestor, fechar, feito }: { m: M; gestor: boolean; fechar: () => void; feito: () => Promise<void> }) {
  const [modo, setModo] = useState<null | 'valor' | 'cancelar'>(null); const agir = (acao: string, x: object = {}) => async () => { await funcao('gestor-mensalidade', { id: m.id, acao, ...x }); await feito(); };
  return <Folha titulo={`${m.pagador}: ${reais(m.valor)}`} fechar={fechar}><p><Selo s={est(m)} /><br />{mes(m.competencia)}, vencimento {data(m.vencimento)}<br />Alunos: {m.alunos?.join(', ')}<br />{m.pagador_email}{m.paga_em && <><br />Pago em {data(m.paga_em)}, {FORMA[m.forma!]}</>}{m.observacao && <><br />Observação: {m.observacao}</>}</p>
    {m.pagamentos.map((p) => <section key={p.id} className={p.conferir ? 'alerta' : 'bloco'}><h3>Pix de {reais(p.valor)}{p.status !== 'aprovado' && ` (${p.status})`}</h3>{p.conferir && <p>{p.conferir}. Confira no Mercado Pago antes de decidir.</p>}
      {gestor && p.status === 'aprovado' && <Acao classe="perigo" confirmar={`Devolver ${reais(p.valor)} para ${m.pagador}? O dinheiro sai da sua conta do Mercado Pago.`} fazer={async () => { await funcao('gestor-mensalidade', { id: p.id, acao: 'devolver' }); await feito(); }}>Devolver este Pix</Acao>}
      {gestor && p.conferir && <Acao classe="fraco" fazer={async () => { await rpc('resolver_conferencia', { p_pagamento: p.id }); await feito(); }}>Já resolvi</Acao>}</section>)}
    {!gestor ? <p className="fraco-t">Somente gestores podem alterar mensalidades.</p> : <div className="bloco">
      {m.status === 'aberta' && !modo && <><Acao confirmar={`Confirmar que recebeu ${reais(m.valor)} em dinheiro de ${m.pagador}?`} fazer={agir('dinheiro')}>Recebi em dinheiro</Acao><button className="botao fraco" onClick={() => setModo('valor')}>Mudar valor</button></>}
      {['aberta', 'estornada'].includes(m.status) && !modo && <button className="botao perigo" onClick={() => setModo('cancelar')}>Cancelar mensalidade</button>}
      {(['cancelada', 'estornada'].includes(m.status) || (m.status === 'paga' && m.forma !== 'pix')) && !modo && <Acao classe="fraco" confirmar="Voltar esta mensalidade para em aberto?" fazer={agir('reabrir')}>{m.forma === 'voucher' ? 'Desfazer voucher' : m.status === 'paga' ? 'Desfazer pagamento em dinheiro' : 'Reabrir mensalidade'}</Acao>}
      {modo === 'valor' && <Formulario botao="Salvar valor" enviar={async (f) => { const v = centavos(f.v); if (!v || v <= 0) throw new Error('Confira o valor.'); await agir('valor', { valor: v, obs: f.o })(); }}><Campo rotulo="Novo valor (R$)" name="v" inputMode="decimal" defaultValue={emReais(m.valor)} required /><Campo rotulo="Motivo" name="o" required /></Formulario>}
      {modo === 'cancelar' && <Formulario botao="Confirmar cancelamento" enviar={async (f) => { await agir('cancelar', { obs: f.o })(); }}><Campo rotulo="Motivo" name="o" required /></Formulario>}</div>}</Folha>;
}
