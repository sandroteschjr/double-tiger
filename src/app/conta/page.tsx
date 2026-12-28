'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { dataHora, rpc, sb, tabela } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Acao, Carregando, Folha, Formulario, Texto, Vazio, useDados } from '@/ui/pecas';
type A = { id: number; titulo: string; texto: string; link: string | null; criado_em: string };
export default function Conta() {
  const { ctx, atualizar, offline } = useCtx(); const [pedir, setP] = useState(false); const [ok, setOk] = useState(false); const [inst, setI] = useState<'ios' | 'outro' | null>(null);
  const { d, erro } = useDados(() => tabela<A[]>(sb.from('avisos').select('id,titulo,texto,link,criado_em').order('id', { ascending: false }).limit(30)));
  useEffect(() => { if (!matchMedia('(display-mode: standalone)').matches) setI(/iphone|ipad/i.test(navigator.userAgent) ? 'ios' : 'outro'); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (d && ctx.avisos_novos) rpc('ler_avisos').then(atualizar).catch(() => {}); }, [d]);
  return <><div><h1>{ctx.perfil.nome}</h1><p className="fraco-t">{ctx.perfil.email}</p></div>
    <section style={{ display: 'grid', gap: 12 }}><h2>Avisos</h2>{erro ? <Vazio>{erro}</Vazio> : !d ? <Carregando /> : !d.length ? <p className="fraco-t">Nenhum aviso ainda.</p> : <ul className="lista">{d.map((a) => <li key={a.id}>{a.link ? <Link href={a.link}><b>{a.titulo}</b></Link> : <b>{a.titulo}</b>}{a.texto && <span>{a.texto}</span>}<span className="fraco-t">{dataHora(a.criado_em)}</span></li>)}</ul>}</section>
    {inst && <section className="bloco"><h2>Instalar no celular</h2><p>{inst === 'ios' ? 'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".' : 'No Chrome, abra o menu de três pontos e toque em "Instalar aplicativo" ou "Adicionar à tela inicial".'}</p></section>}
    <section className="bloco"><h2>Seus dados</h2><Link href="/privacidade/">Termo de privacidade</Link>{ok ? <p role="status">Pedido enviado. Um gestor vai analisar.</p> : <button className="botao fraco" disabled={offline} onClick={() => setP(true)}>Pedir cópia, correção ou exclusão</button>}
      <Acao classe="fraco" confirmar="Sair da conta neste aparelho?" fazer={() => sb.auth.signOut({ scope: 'local' })}>Sair da conta</Acao></section>
    {pedir && <Folha titulo="Pedido sobre seus dados" fechar={() => setP(false)}><Formulario botao="Enviar pedido" enviar={async (f) => { await rpc('pedir_privacidade', { p_texto: f.texto }); setP(false); setOk(true); }}><Texto rotulo="O que você precisa?" name="texto" minLength={5} maxLength={1000} required /></Formulario></Folha>}</>;
}
