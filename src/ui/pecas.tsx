'use client';
import { useEffect, useId, useRef, useState, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { arquivo, type Graduacao } from '@/lib/sb';

export function Campo({ rotulo, dica, ...p }: { rotulo: string; dica?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="campo"><label htmlFor={id}>{rotulo}</label><input id={id} aria-describedby={dica ? id + 'd' : undefined} {...p} />{dica && <small id={id + 'd'}>{dica}</small>}</div>;
}
export function Escolha({ rotulo, children, ...p }: { rotulo: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div className="campo"><label htmlFor={id}>{rotulo}</label><select id={id} {...p}>{children}</select></div>;
}
export function Texto({ rotulo, ...p }: { rotulo: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <div className="campo"><label htmlFor={id}>{rotulo}</label><textarea id={id} rows={5} {...p} /></div>;
}

/** Botão que trava enquanto a ação roda e mostra o erro logo abaixo. */
export function Acao({ children, fazer, classe = '', confirmar, disabled }: { children: ReactNode; fazer: () => Promise<unknown>; classe?: string; confirmar?: string; disabled?: boolean }) {
  const [ocupado, setO] = useState(false); const [erro, setE] = useState('');
  return <div className="acao">
    <button type="button" className={`botao ${classe}`} disabled={ocupado || disabled} onClick={async () => {
      if (confirmar && !window.confirm(confirmar)) return;
      setO(true); setE('');
      try { await fazer(); } catch (e) { setE((e as Error).message); } finally { setO(false); }
    }}>{ocupado ? 'Aguarde…' : children}</button>
    {erro && <p className="erro" role="alert">{erro}</p>}
  </div>;
}
export function Formulario({ enviar, botao, children }: { enviar: (f: Record<string, string>) => unknown; botao: string; children: ReactNode }) {
  const [ocupado, setO] = useState(false); const [erro, setE] = useState('');
  return <form className="form" onSubmit={async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setO(true); setE('');
    try { await enviar(f); } catch (x) { setE((x as Error).message); } finally { setO(false); }
  }}>{children}{erro && <p className="erro" role="alert">{erro}</p>}<button className="botao" disabled={ocupado}>{ocupado ? 'Aguarde…' : botao}</button></form>;
}

export function Folha({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={r} className="folha" aria-label={titulo} onCancel={(e) => { e.preventDefault(); fechar(); }} onClick={(e) => { if (e.target === r.current) fechar(); }}>
    <div className="folha-dentro"><header><h2>{titulo}</h2><button type="button" className="fechar" onClick={fechar} aria-label="Fechar">✕</button></header>{children}</div>
  </dialog>;
}

export function Foto({ caminho, nome, balde = 'fotos', classe = 'foto' }: { caminho: string | null; nome: string; balde?: string; classe?: string }) {
  const [src, setS] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null, vivo = true; setS(null);
    if (caminho) arquivo(balde, caminho).then((u) => { if (vivo) setS(url = u); else if (u) URL.revokeObjectURL(u); }).catch(() => {});
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [caminho, balde]);
  if (src) return <img className={classe} src={src} alt={balde === 'fotos' ? `Foto de ${nome}` : ''} />;
  if (balde !== 'fotos') return <div className={classe} aria-hidden />;
  return <div className={`${classe} sem-foto`} role="img" aria-label={`${nome}, sem foto`}>{nome.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</div>;
}

/** A faixa do aluno, com a cor da graduação. Nas pretas, um risco branco por Dan. */
export function Faixa({ g }: { g: Graduacao | null }) {
  if (!g) return <div className="faixa vaga">A faixa aparece aqui depois da aprovação</div>;
  const fundo = g.cor2 ? `linear-gradient(${g.cor} 50%, ${g.cor2} 50%)` : g.cor;
  return <div className="faixa" style={{ background: fundo }} role="img" aria-label={g.nome}>{g.dan && <span className="dans">{Array.from({ length: g.dan }, (_, i) => <i key={i} />)}</span>}</div>;
}
export function Selo({ s }: { s: string | null }) {
  const t: Record<string, [string, string]> = { em_dia: ['Em dia', 'bom'], em_atraso: ['Em atraso', 'ruim'], em_analise: ['Em análise', 'medio'], pendente: ['Aguardando professor', 'medio'],
    aguardando_responsavel: ['Aguardando responsável', 'medio'], recusado: ['Recusado', 'ruim'], inativo: ['Inativo', 'neutro'], paga: ['Paga', 'bom'], aberta: ['Em aberto', 'medio'], cancelada: ['Cancelada', 'neutro'],
    estornada: ['Devolvida', 'neutro'], contestada: ['Contestada', 'ruim'] };
  const [txt, c] = t[s ?? ''] ?? [s, 'neutro'];
  return s ? <span className={`selo ${c}`}>{txt}</span> : null;
}
export const Carregando = () => <p className="vazio" role="status">Carregando…</p>;
export const Vazio = ({ children }: { children: ReactNode }) => <div className="vazio">{children}</div>;

/** Busca dados ao abrir a tela e permite atualizar depois. */
export function useDados<T>(buscar: () => Promise<T>, deps: unknown[] = []) {
  const [d, setD] = useState<T | null>(null); const [erro, setE] = useState(''); const vez = useRef(0);
  const atualizar = async () => { const v = ++vez.current; try { const x = await buscar(); if (v === vez.current) { setD(x); setE(''); } } catch (e) { if (v === vez.current) setE((e as Error).message); } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { atualizar(); }, deps);
  return { d, erro, atualizar };
}
export const ErroTela = ({ erro, tentar }: { erro: string; tentar: () => void }) => <Vazio><p>{erro}</p><button className="botao fraco" onClick={tentar}>Tentar de novo</button></Vazio>;
