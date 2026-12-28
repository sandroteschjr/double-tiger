'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { guardar, lembrar, limparAparelho, rpc, sb, type Contexto } from '@/lib/sb';
import { Carregando, ErroTela } from './pecas';
import { Termo } from './termo';

const C = createContext<{ ctx: Contexto; atualizar: () => Promise<void>; offline: boolean } | null>(null);
export const useCtx = () => useContext(C)!;
const LIVRES = ['/entrar/', '/privacidade/'];

const I = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const ABAS = [
  ['/', 'Carteirinha', 'M3 5h18v14H3zM8 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4M5.5 16c.6-1.3 4.400-1.300 5 0M14 10h4M14 14h4'],
  ['/treinos/', 'Treinos', 'M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5'],
  ['/noticias/', 'Notícias', 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7.500 9h6M7.500 12.500h6M7.500 16h3.500'],
  ['/pagamento/', 'Pagamento', 'M12 3l9 9-9 9-9-9zM8.500 12l3.500-3.500 3.500 3.500-3.500 3.500z'],
];

export function Casca({ children }: { children: ReactNode }) {
  const rota = usePathname(), ir = useRouter();
  const [ctx, setCtx] = useState<Contexto | null>(null); const [offline, setOff] = useState(false); const [erro, setErro] = useState('');
  const livre = LIVRES.includes(rota); const rotaR = useRef(rota); rotaR.current = rota;

  const atualizar = useCallback(async () => {
    try {
      const c = await rpc<Contexto>('meu_contexto');
      if (!c) { await sb.auth.signOut({ scope: 'local' }); return; }
      setCtx(c); guardar('ctx', c); setOff(false); setErro('');
    } catch (e) {
      const velho = lembrar<Contexto>('ctx');
      if (velho) { setCtx(velho); setOff(true); } else setErro((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    const velho = lembrar<Contexto>('ctx'); if (velho) setCtx(velho);
    const { data: { subscription } } = sb.auth.onAuthStateChange((ev, s) => {
      // Sair do retorno do login antes de chamar o banco evita travar a sessão.
      setTimeout(async () => {
        if (ev === 'SIGNED_OUT') { await limparAparelho(); setCtx(null); ir.replace('/entrar/'); }
        else if (ev === 'INITIAL_SESSION' && !s) {
          if (lembrar('ctx') && !navigator.onLine) setOff(true);
          else { await limparAparelho(); setCtx(null); if (!LIVRES.includes(rotaR.current)) ir.replace('/entrar/'); }
        } else if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN' || ev === 'USER_UPDATED')) atualizar();
      }, 0);
    });
    const volta = () => { if (document.visibilityState === 'visible' && lembrar('ctx')) atualizar(); };
    window.addEventListener('online', volta); document.addEventListener('visibilitychange', volta);
    return () => { subscription.unsubscribe(); window.removeEventListener('online', volta); document.removeEventListener('visibilitychange', volta); };
  }, [atualizar, ir]);
  useEffect(() => { if (ctx && rota === '/entrar/') ir.replace('/'); }, [ctx, rota, ir]);
  useEffect(() => { window.scrollTo(0, 0); }, [rota]);

  if (livre) return <main className="livre">{children}</main>;
  if (!ctx) return <main className="livre">{erro ? <ErroTela erro={erro} tentar={atualizar} /> : <div className="abertura"><img src="/logo.webp" alt="Double Tiger" width="186" height="234" /><Carregando /></div>}</main>;
  if (!ctx.perfil.termo_ok) return <main className="livre"><Termo nome={ctx.perfil.nome} pronto={atualizar} /></main>;
  const painel = rota.startsWith('/painel');
  return <C.Provider value={{ ctx, atualizar, offline }}>
    <header className="topo">
      <Link href="/" className="marca"><img src="/logo.webp" alt="" width="35" height="44" /><b>Double Tiger</b></Link>
      <nav aria-label="Conta">
        {ctx.perfil.professor && <Link href={painel ? '/' : '/painel/'} className="pilula">{painel ? 'Ver como aluno' : 'Painel'}</Link>}
        <Link href="/conta/" className="conta" aria-label={ctx.avisos_novos ? `Conta e avisos, ${ctx.avisos_novos} novos` : 'Conta e avisos'}>
          <I d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.500 20c1-4 14-4 15 0" />{ctx.avisos_novos > 0 && <span className="conta-n">{ctx.avisos_novos}</span>}</Link>
      </nav>
    </header>
    {offline && <p className="sem-net" role="status">Sem internet. Dados de {new Date(ctx.atualizado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</p>}
    <main className="tela">{children}</main>
    <nav className="abas" aria-label="Principal">{ABAS.map(([h, n, d]) => <Link key={h} href={h} aria-current={rota === h ? 'page' : undefined}><I d={d} /><span>{n}</span></Link>)}</nav>
  </C.Provider>;
}
