'use client';
import Link from 'next/link';
import { rpc, type AlunoPainel } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Carregando, ErroTela, useDados } from '@/ui/pecas';
export default function Painel() {
  const { ctx } = useCtx();
  const { d, erro, atualizar } = useDados(() => rpc<AlunoPainel[]>('painel_alunos'));
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  const at = d.filter((a) => a.status === 'ativo'), esp = d.filter((a) => a.status === 'aguardando_responsavel').length, atr = at.filter((a) => a.situacao === 'em_atraso').length;
  return <><h1>Painel</h1><dl className="numeros"><div><dt>Ativos</dt><dd>{at.length}</dd></div><div><dt>Em atraso</dt><dd>{atr}</dd></div><div><dt>Aguardando</dt><dd>{esp}</dd></div></dl>
    <ul className="lista toque">{[['alunos', 'Alunos', 'Cadastrar, editar e desativar'], ['pagamentos', 'Mensalidades', 'Quem pagou, quem deve e total do mês'], ...(ctx.perfil.gestor ? [['vouchers', 'Vouchers', 'Dar desconto ou isentar uma mensalidade']] : []), ['locais', 'Locais e horários', 'Polos, aulas e professores'], ['../noticias', 'Notícias', 'Publicar, editar e apagar'], ['ajustes', 'Ajustes', 'Valores, acessos e pedidos de privacidade']]
      .map(([h, t, s]) => <li key={h}><Link href={h.startsWith('..') ? '/noticias/' : `/painel/${h}/`}><h3>{t}</h3><span className="fraco-t">{s}</span></Link></li>)}</ul></>;
}
