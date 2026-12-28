'use client';
import { useState } from 'react';
import { DIAS, guardar, lembrar, rpc, telefone, type Polo } from '@/lib/sb';
import { Carregando, ErroTela, useDados } from '@/ui/pecas';
export default function Treinos() {
  const [cid, setC] = useState('');
  const { d, erro, atualizar } = useDados(async () => { try { const p = await rpc<Polo[]>('listar_treinos'); guardar('treinos', p); return p; } catch (e) { const v = lembrar<Polo[]>('treinos'); if (v) return v; throw e; } });
  if (erro) return <ErroTela erro={erro} tentar={atualizar} />; if (!d) return <Carregando />;
  const cidades = [...new Set(d.map((p) => p.cidade))];
  return <><h1>Treinos</h1><div className="fichas" role="group" aria-label="Filtrar por cidade"><button aria-pressed={!cid} onClick={() => setC('')}>Todas</button>{cidades.map((c) => <button key={c} aria-pressed={cid === c} onClick={() => setC(c)}>{c}</button>)}</div>
    {cidades.filter((c) => !cid || c === cid).map((c) => <section key={c} style={{ display: 'grid', gap: 14 }}><h2 className="cidade">{c}</h2>
      {d.filter((p) => p.cidade === c).map((p) => <article key={p.id} className="polo"><div><h3>{p.nome}</h3>{p.endereco && <p className="fraco-t">{p.endereco}</p>}</div>
        <ul className="aulas">{p.aulas.map((a) => <li key={a.id}><span className="dias">{a.dias.map((x) => DIAS[x]).join(', ')}</span><span className="hora">{a.inicio} às {a.fim}{a.turma && ` (${a.turma})`}</span>
          <span style={{ gridColumn: 2 }}>{a.professor ?? 'Professor a definir'}{a.telefone && <><br /><a href={`https://wa.me/55${a.telefone}`} target="_blank" rel="noreferrer">WhatsApp {telefone(a.telefone)}</a></>}</span></li>)}</ul>
        {p.mapa_url && <a className="botao fraco" href={p.mapa_url} target="_blank" rel="noreferrer">Abrir no mapa</a>}</article>)}</section>)}</>;
}
