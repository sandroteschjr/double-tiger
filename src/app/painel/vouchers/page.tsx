'use client';
import { useState } from 'react';
import { centavos, data, hoje, mes, reais, rpc, type AlunoPainel } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Acao, Campo, Carregando, ErroTela, Escolha, Folha, Formulario, Vazio, useDados } from '@/ui/pecas';
type V = { id: string; codigo: string; percentual: number | null; valor: number | null; aluno: string | null; usos_max: number; validade: string | null; motivo: string | null; ativo: boolean; vencido: boolean; usos: { nome: string; mes: string; desconto: number }[] };
const oque = (v: V) => v.percentual === 100 ? 'Isenção total' : v.percentual ? `${v.percentual}% de desconto` : `${reais(v.valor!)} de desconto`;
const estado = (v: V) => !v.ativo ? ['Desativado', 'neutro'] : v.vencido ? ['Vencido', 'neutro'] : v.usos.length >= v.usos_max ? ['Usado', 'neutro'] : ['Disponível', 'bom'];
export default function Vouchers() {
  const { ctx } = useCtx(); const [novo, setN] = useState(false); const [ver, setV] = useState<string | null>(null); const [tipo, setT] = useState('isento'); const [copiado, setC] = useState(false);
  const { d, erro, atualizar } = useDados(async () => { const [v, a] = await Promise.all([rpc<V[]>('listar_vouchers'), rpc<AlunoPainel[]>('painel_alunos')]); return { v, a: a.filter((x) => x.status === 'ativo') }; });
  if (!ctx.perfil.gestor) return <Vazio>Somente gestores podem usar vouchers.</Vazio>;
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  // Depois de criar, "#CODIGO" abre o voucher novo.
  const pronto = ver?.startsWith('#') ? ver.slice(1) : null, atual = d.v.find((v) => v.id === ver || v.codigo === pronto);
  const criar = async (f: Record<string, string>) => {
    const pct = tipo === 'isento' ? 100 : tipo === 'pct' ? +f.pct : null, valor = tipo === 'valor' ? centavos(f.valor) : null;
    if (tipo === 'valor' && (!valor || valor <= 0)) throw new Error('Confira o valor do desconto.');
    const c = await rpc<string>('criar_voucher', { p: { codigo: f.codigo, percentual: pct, valor, aluno: f.aluno, usos: +f.usos, validade: f.validade, motivo: f.motivo } });
    await atualizar(); setN(false); setV('#' + c);
  };
  const copiar = async (c: string) => { try { await navigator.clipboard.writeText(c); setC(true); setTimeout(() => setC(false), 3000); } catch { window.prompt('Copie o código:', c); } };
  return <><h1>Vouchers</h1><p>Crie um código de desconto ou isenção e envie ao aluno. Ele digita na tela Pagamento, na mensalidade em aberto.</p><button className="botao" onClick={() => { setT('isento'); setN(true); }}>Criar voucher</button>
    {!d.v.length ? <Vazio>Nenhum voucher criado.</Vazio> : <ul className="lista toque">{d.v.map((v) => { const [t, c] = estado(v); return <li key={v.id}><button onClick={() => setV(v.id)}><span className="linha"><b>{v.codigo}</b><span className={`selo ${c}`}>{t}</span></span><span className="fraco-t">{oque(v)}, {v.aluno ?? 'qualquer aluno'}. Usado {v.usos.length} de {v.usos_max}</span></button></li>; })}</ul>}
    {novo && <Folha titulo="Criar voucher" fechar={() => setN(false)}><Formulario botao="Criar voucher" enviar={criar}>
      <Escolha rotulo="Tipo" name="tipo" value={tipo} onChange={(e) => setT(e.target.value)}><option value="isento">Isenção total (não paga nada)</option><option value="pct">Desconto em %</option><option value="valor">Desconto em R$</option></Escolha>
      {tipo === 'pct' && <Campo rotulo="Desconto (%)" name="pct" type="number" inputMode="numeric" min={1} max={99} required />}
      {tipo === 'valor' && <Campo rotulo="Desconto (R$)" name="valor" inputMode="decimal" placeholder="20,00" required />}
      <Escolha rotulo="Para quem" name="aluno" defaultValue=""><option value="">Qualquer aluno, uma vez cada</option>{d.a.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</Escolha>
      <Campo rotulo="Quantas mensalidades pode cobrir" name="usos" type="number" inputMode="numeric" min={1} max={1000} defaultValue={1} dica="Cada uso vale para uma mensalidade." required />
      <Campo rotulo="Código (opcional)" name="codigo" maxLength={20} autoCapitalize="characters" autoComplete="off" dica="Em branco, o aplicativo cria um código difícil de adivinhar." />
      <Campo rotulo="Válido até (opcional)" name="validade" type="date" min={hoje()} /><Campo rotulo="Motivo (opcional)" name="motivo" maxLength={200} dica="Só gestores veem." /></Formulario></Folha>}
    {atual && !novo && <Folha titulo={pronto ? 'Voucher criado' : 'Voucher'} fechar={() => setV(null)}><p className="voucher">{atual.codigo}</p>
      <button className="botao" onClick={() => copiar(atual.codigo)}>{copiado ? 'Código copiado' : 'Copiar código'}</button>
      <p>{oque(atual)}<br />Para: {atual.aluno ?? 'qualquer aluno, uma vez cada'}<br />Usado {atual.usos.length} de {atual.usos_max}<br />{atual.validade ? `Válido até ${data(atual.validade)}` : 'Sem data de validade'}{atual.motivo && <><br />Motivo: {atual.motivo}</>}</p>
      {atual.usos.length > 0 && <ul className="lista">{atual.usos.map((u, i) => <li key={i}><div className="linha"><b>{u.nome}</b><b>{reais(u.desconto)}</b></div><span className="fraco-t">{mes(u.mes)}</span></li>)}</ul>}
      <Acao classe={atual.ativo ? 'perigo' : 'fraco'} fazer={async () => { await rpc('ativar_voucher', { p_id: atual.id, p_ativo: !atual.ativo }); await atualizar(); setV(null); }}>{atual.ativo ? 'Desativar voucher' : 'Reativar voucher'}</Acao></Folha>}</>;
}
