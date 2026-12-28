'use client';
import { useState } from 'react';
import { centavos, data, emReais, hoje, listas, rpc, sb, telefone, type AlunoPainel } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { CamposAluno } from '@/ui/cadastro';
import { Carteira } from '@/ui/carteira';
import { Acao, Campo, Carregando, ErroTela, Escolha, Folha, Formulario, Selo, Vazio, useDados } from '@/ui/pecas';
const FILTROS = [['', 'Todos'], ['em_atraso', 'Em atraso'], ['em_dia', 'Em dia'], ['espera', 'Aguardando'], ['inativo', 'Inativos']];
export default function Alunos() {
  const { ctx } = useCtx(); const [busca, setB] = useState(''); const [polo, setP] = useState(''); const [fil, setF] = useState(''); const [ed, setEd] = useState<Partial<AlunoPainel> | null>(null);
  const { d, erro, atualizar } = useDados(async () => { const [a, l] = await Promise.all([rpc<AlunoPainel[]>('painel_alunos'), listas()]); return { a, l }; });
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  const limpo = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const v = d.a.filter((a) => limpo(a.nome).includes(limpo(busca)) && (!polo || a.polo_id === +polo) && (fil === 'inativo' ? a.status === 'inativo' : fil === 'espera' ? a.status === 'aguardando_responsavel' : fil ? a.situacao === fil : a.status !== 'inativo'));
  const feito = async () => { setEd(null); await atualizar(); };
  return <><h1>Alunos</h1><button className="botao" onClick={() => setEd({})}>Cadastrar aluno</button>
    <Campo rotulo="Buscar por nome" type="search" value={busca} onChange={(e) => setB(e.target.value)} /><Escolha rotulo="Local" value={polo} onChange={(e) => setP(e.target.value)}><option value="">Todos os locais</option>{d.l.polos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Escolha>
    <div className="fichas" role="group" aria-label="Situação">{FILTROS.map(([k, t]) => <button key={k} aria-pressed={fil === k} onClick={() => setF(k)}>{t}</button>)}</div><p className="fraco-t">{v.length} {v.length === 1 ? 'aluno' : 'alunos'}</p>
    {!v.length ? <Vazio>Nenhum aluno com este filtro.</Vazio> : <ul className="lista toque">{v.map((a) => <li key={a.id}><button onClick={() => setEd(a)}><span className="linha"><b>{a.nome}</b><Selo s={a.status === 'ativo' ? a.situacao : a.status} /></span><span className="fraco-t">{a.graduacao?.nome ?? a.pedido?.graduacao}, {a.polo}{!a.entrou && '. Ainda não entrou no aplicativo'}</span></button></li>)}</ul>}
    {ed && <Folha titulo={ed.id ? ed.nome! : 'Cadastrar aluno'} fechar={() => setEd(null)}>{ed.id ? <Ver a={ed as AlunoPainel} l={d.l} gestor={ctx.perfil.gestor} pronto={feito} /> : <Ficha a={ed} l={d.l} pronto={feito} />}</Folha>}</>;
}
/** Primeiro a carteirinha e os dados; editar e cobrança só quando pedir. */
function Ver({ a, l, gestor, pronto }: { a: AlunoPainel; l: Awaited<ReturnType<typeof listas>>; gestor: boolean; pronto: () => Promise<void> }) {
  const [editar, setE] = useState(false);
  if (editar) return <><Ficha a={a} l={l} pronto={pronto} />{gestor && <Cobranca a={a} pronto={pronto} />}<button className="link" onClick={() => setE(false)}>Voltar à carteirinha</button></>;
  const linhas: [string, string | null][] = [['Telefone', telefone(a.telefone)], ['E-mail', a.login_email], ['Endereço', a.endereco], ...(a.menor || a.responsavel_id ? [['Responsável', a.responsavel_nome], ['E-mail do responsável', a.responsavel_email ?? a.convite_email]] as [string, string | null][] : [])];
  return <><Carteira a={a} /><h2>Dados cadastrais</h2><dl className="ficha">{linhas.map(([t, v]) => <div key={t}><dt>{t}</dt><dd>{v || 'Não informado'}</dd></div>)}</dl>
    {a.historico.length > 0 && <><h2>Histórico de graduação</h2><ul className="lista">{a.historico.map((h, i) => <li key={i}><b>{h.graduacao}</b><span className="fraco-t">{data(h.em)}</span></li>)}</ul></>}
    <button className="botao" onClick={() => setE(true)}>{gestor ? 'Editar dados e cobrança' : 'Editar dados'}</button></>;
}
function Ficha({ a, l, pronto }: { a: Partial<AlunoPainel>; l: Awaited<ReturnType<typeof listas>>; pronto: () => Promise<void> }) {
  const editavel = !a.id || a.status === 'ativo' || a.status === 'inativo';
  if (!editavel) return <p>Aguardando a autorização do responsável{a.convite_email && ` (${a.convite_email})`}.</p>;
  return <Formulario botao="Salvar" enviar={async (f) => { await rpc('salvar_aluno', { p: { ...f, id: a.id } }); await pronto(); }}>
    <Campo rotulo="Nome completo" name="nome" defaultValue={a.nome} minLength={3} required /><div className="dupla"><Campo rotulo="Nascimento" name="nascimento" type="date" max={hoje()} defaultValue={a.nascimento ?? ''} required /><Campo rotulo="Início" name="inicio" type="date" max={hoje()} defaultValue={a.inicio ?? ''} required /></div>
    <CamposAluno a={a} l={l} /><Campo rotulo="Telefone (opcional)" name="telefone" type="tel" defaultValue={telefone(a.telefone)} /><Campo rotulo="Endereço (opcional)" name="endereco" defaultValue={a.endereco ?? ''} minLength={5} maxLength={200} dica="Rua, número, bairro e cidade." />
    {(!a.id || !a.entrou) && <Campo rotulo="E-mail do aluno" name="login_email" type="email" defaultValue={a.login_email ?? ''} dica="Com este e-mail o aluno entra e encontra o cadastro pronto. Para menores, é opcional." />}
    {!a.id && <Campo rotulo="E-mail do responsável" name="responsavel_email" type="email" dica="Obrigatório para menores de 18 anos." />}
    {a.id && <Escolha rotulo="Cadastro" name="status" defaultValue={a.status}><option value="ativo">Ativo</option><option value="inativo">Desativado (sem novas mensalidades)</option></Escolha>}</Formulario>;
}
function Cobranca({ a, pronto }: { a: AlunoPainel; pronto: () => Promise<void> }) {
  return <section className="bloco"><h2>Cobrança</h2><Formulario botao="Salvar cobrança" enviar={async (f) => { const v = f.valor.trim() ? centavos(f.valor) : null; if (f.valor.trim() && (v === null || v < 0)) throw new Error('Confira o valor.'); await rpc('definir_cobranca', { p_aluno: a.id, p_valor: v, p_dia: f.dia ? +f.dia : null, p_pagador_email: f.pagador || null }); await pronto(); }}>
    <div className="dupla"><Campo rotulo="Valor próprio (R$)" name="valor" inputMode="decimal" defaultValue={emReais(a.valor_especial)} placeholder="Padrão" /><Campo rotulo="Dia do vencimento" name="dia" type="number" min={1} max={28} defaultValue={a.dia_vencimento ?? ''} placeholder="Padrão" /></div>
    <p className="fraco-t">Deixe em branco para usar o padrão. Use 0 para isentar sempre. Para um mês só, crie um voucher. O dia vale para todos os alunos do mesmo pagador.</p>
    <Campo rotulo="E-mail de quem paga" name="pagador" type="email" defaultValue={a.responsavel_email ?? ''} dica={a.menor ? 'Para trocar o responsável de um menor, é preciso um novo convite.' : 'Para plano família entre adultos, informe o mesmo pagador nos cadastros.'} readOnly={a.menor} /></Formulario>
    <Acao classe="perigo" confirmar={`Excluir de vez os dados pessoais de ${a.nome}? Só os registros de pagamento serão mantidos. Não dá para desfazer.`} fazer={async () => { const foto = await rpc<string | null>('excluir_dados_aluno', { p_aluno: a.id }); if (foto) await sb.storage.from('fotos').remove([foto]); await pronto(); }}>Excluir dados pessoais</Acao></section>;
}
