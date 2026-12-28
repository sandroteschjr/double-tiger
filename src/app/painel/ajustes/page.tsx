'use client';
import { centavos, dataHora, emReais, rpc, sb, tabela } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Acao, Campo, Carregando, ErroTela, Escolha, Formulario, Vazio, useDados } from '@/ui/pecas';
import { useState } from 'react';
export default function Ajustes() {
  const { ctx } = useCtx(); const [ok, setOk] = useState('');
  const { d, erro, atualizar } = useDados(async () => { const [[c], prof, priv, aud] = await Promise.all([tabela<any[]>(sb.from('configuracao').select('*')), tabela<any[]>(sb.from('perfis').select('id,nome,email,gestor').eq('professor', true).order('nome')),
    tabela<any[]>(sb.from('pedidos_privacidade').select('*').is('resolvido_em', null).order('id')), tabela<any[]>(sb.from('auditoria').select('*').order('id', { ascending: false }).limit(30))]); return { c, prof, priv, aud }; });
  if (!ctx.perfil.gestor) return <><h1>Ajustes</h1><Vazio>Somente gestores podem mudar valores e acessos.</Vazio></>;
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  return <><h1>Ajustes</h1>{ok && <p role="status">{ok}</p>}
    <section className="bloco"><h2>Mensalidade</h2><Formulario botao="Salvar valores" enviar={async (f) => { const i = centavos(f.i), m = centavos(f.f); if (i === null || m === null || i < 0 || m < 0) throw new Error('Confira os valores.'); await rpc('salvar_configuracao', { p_individual: i, p_familia: m, p_minimo: +f.n, p_dia: +f.d }); setOk('Valores salvos.'); await atualizar(); }}>
      <div className="dupla"><Campo rotulo="Individual (R$)" name="i" inputMode="decimal" defaultValue={emReais(d.c.valor_individual)} required /><Campo rotulo="Família, por pessoa" name="f" inputMode="decimal" defaultValue={emReais(d.c.valor_familia)} required /></div>
      <div className="dupla"><Campo rotulo="Mínimo da família" name="n" type="number" min={2} max={10} defaultValue={d.c.familia_minimo} required /><Campo rotulo="Dia do vencimento" name="d" type="number" min={1} max={28} defaultValue={d.c.dia_vencimento} required /></div><p className="fraco-t">Vale para as próximas mensalidades. As já criadas não mudam.</p></Formulario></section>
    <section className="bloco"><h2>Professores e gestores</h2><ul className="lista">{d.prof.map((p) => <li key={p.id}><div className="linha"><b>{p.nome || p.email}</b><span>{p.gestor ? 'Gestor' : 'Professor'}</span></div><span className="fraco-t">{p.email}</span></li>)}</ul>
      <Formulario botao="Salvar acesso" enviar={async (f) => { await rpc('definir_acesso', { p_email: f.e, p_professor: f.a !== 'aluno', p_gestor: f.a === 'gestor' }); setOk('Acesso salvo.'); await atualizar(); }}><Campo rotulo="E-mail da conta" name="e" type="email" dica="A pessoa precisa ter criado a conta antes." required /><Escolha rotulo="Acesso" name="a"><option value="professor">Professor: vê tudo e aprova</option><option value="gestor">Gestor: também muda valores e acessos</option><option value="aluno">Remover acesso de professor</option></Escolha></Formulario></section>
    <section className="bloco"><h2>Pedidos sobre dados pessoais</h2>{!d.priv.length ? <p className="fraco-t">Nenhum pedido em aberto.</p> : <ul className="lista">{d.priv.map((p) => <li key={p.id}><span>{p.texto}</span><span className="fraco-t">{dataHora(p.criado_em)}</span><Acao classe="fraco" fazer={async () => { await rpc('resolver_privacidade', { p_id: p.id }); await atualizar(); }}>Marcar como resolvido</Acao></li>)}</ul>}</section>
    <section className="bloco"><h2>Últimas ações</h2><ul className="lista">{d.aud.map((x) => <li key={x.id}><b>{x.acao}</b><span className="fraco-t">{x.alvo}<br />{dataHora(x.em)}</span></li>)}</ul></section></>;
}
