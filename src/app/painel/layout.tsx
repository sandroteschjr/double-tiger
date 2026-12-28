'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCtx } from '@/ui/casca';
import { Vazio } from '@/ui/pecas';
export default function L({ children }: { children: React.ReactNode }) {
  const { ctx, offline } = useCtx(); const r = usePathname();
  if (!ctx.perfil.professor) return <Vazio>Esta área é só para professores.</Vazio>;
  if (offline) return <Vazio>O painel precisa de internet.</Vazio>;
  return <>{r !== '/painel/' && <Link href="/painel/">Voltar ao painel</Link>}{children}</>;
}
