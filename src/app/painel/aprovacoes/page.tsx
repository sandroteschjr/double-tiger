'use client';
import { useState } from 'react';
import { data, listas, rpc, telefone, type AlunoPainel } from '@/lib/sb';
import { CamposAluno } from '@/ui/cadastro';
import { Acao, Campo, Carregando, ErroTela, Folha, Formulario, Foto, Vazio, useDados } from '@/ui/pecas';
export default function Aprovacoes() {
  const [ver, setV] = useState<AlunoPainel | null>(null); const [rec, setR] = useState<{ t: string; f: (m: string) => Promise<unknown> } | null>(null);
  const { d, erro, atualizar } = useDados(async () => { const [a, l] = await Promise.all([rpc<AlunoPainel[]>('painel_alunos'), listas()]); return { a, l }; });
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  const novos = d.a.filter((a) => a.status === 'pendente'), grads = d.a.filter((a) => a.status === 'ativo' && a.pedido);
  const feito = async () => { setV(null); setR(null); await atualizar(); };
  return <><h1>Aprovações</h1>{!novos.length && !grads.length && <Vazio>Nada aguardando aprovação.</Vazio>}
    {novos.length > 0 && <section style={{ display: 'grid', gap: 12 }}><h2>Cadastros</h2><ul className="lista toque">{novos.map((a) => <li key={a.id}><button onClick={() => setV(a)}><b>{a.nome}</b><span className="fraco-t">{a.pedido?.graduacao}, {a.polo}</span></button></li>)}</ul></section>}
    {grads.length > 0 && <section style={{ display: 'grid', gap: 12 }}><h2>Graduações</h2><ul className="lista">{grads.map((a) => <li key={a.id}><b>{a.nome}</b><span>De {a.graduacao?.nome} para {a.pedido!.graduacao}</span><span className="fraco-t">{a.polo}, pedido em {data(a.pedido!.criado_em)}</span>
      <div className="fila" style={{ marginTop: 8 }}><Acao fazer={async () => { await rpc('decidir_graduacao', { p_pedido: a.pedido!.id, p_aprovar: true }); await feito(); }}>Aprovar</Acao><button className="botao fraco" onClick={() => setR({ t: `Recusar graduação de ${a.nome}`, f: (m) => rpc('decidir_graduacao', { p_pedido: a.pedido!.id, p_aprovar: false, p_motivo: m }) })}>Recusar</button></div></li>)}</ul></section>}
    {ver && !rec && <Folha titulo={ver.nome} fechar={() => setV(null)}><Foto caminho={ver.foto_path} nome={ver.nome} /><p>Nascimento: {data(ver.nascimento)}<br />Início: {data(ver.inicio)}<br />Telefone: {telefone(ver.telefone) || 'não informado'}<br />Endereço: {ver.endereco ?? 'não informado'}<br />{ver.menor && ver.responsavel_nome ? `Responsável: ${ver.responsavel_nome} (${ver.responsavel_email}), autorização registrada` : ver.login_email}</p>
      <Formulario botao="Aprovar cadastro" enviar={async (f) => { await rpc('decidir_cadastro', { p_aluno: ver.id, p_aprovar: true, p_graduacao: +f.graduacao_id, p_polo: +f.polo_id }); await feito(); }}><CamposAluno a={ver} l={d.l} /><p className="fraco-t">Ao aprovar, a mensalidade passa a valer no próximo vencimento.</p></Formulario>
      <button className="botao perigo" onClick={() => setR({ t: `Recusar ${ver.nome}`, f: (m) => rpc('decidir_cadastro', { p_aluno: ver.id, p_aprovar: false, p_graduacao: null, p_polo: null, p_motivo: m }) })}>Recusar</button></Folha>}
    {rec && <Folha titulo={rec.t} fechar={() => setR(null)}><Formulario botao="Confirmar recusa" enviar={async (f) => { await rec.f(f.m); await feito(); }}><Campo rotulo="Motivo" name="m" dica="O aluno verá este texto." required /></Formulario></Folha>}</>;
}
