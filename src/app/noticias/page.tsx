'use client';
import { useState } from 'react';
import { data, reduzir, sb, tabela, traduzir } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Acao, Campo, Carregando, ErroTela, Folha, Formulario, Foto, Texto, Vazio, useDados } from '@/ui/pecas';
type N = { id: number; titulo: string; texto: string; imagem_path: string | null; publicado_em: string };
export default function Noticias() {
  const { ctx } = useCtx(); const [ed, setEd] = useState<Partial<N> | null>(null); const [qtd, setQ] = useState(10); const prof = ctx.perfil.professor;
  const { d, erro, atualizar } = useDados(() => tabela<N[]>(sb.from('noticias').select('id,titulo,texto,imagem_path,publicado_em').order('publicado_em', { ascending: false }).limit(qtd)), [qtd]);
  return <><h1>Notícias</h1>{prof && <button className="botao" onClick={() => setEd({})}>Publicar notícia</button>}
    {erro ? <ErroTela erro={erro} tentar={atualizar} /> : !d ? <Carregando /> : !d.length ? <Vazio>{prof || ctx.alunos.some((a) => a.status === 'ativo') ? 'Nenhuma notícia publicada ainda.' : 'As notícias aparecem depois que o cadastro estiver ativo.'}</Vazio> : d.map((n) => <article key={n.id} className="noticia">
      {n.imagem_path && <Foto balde="noticias" caminho={n.imagem_path} nome="" classe="imagem" />}<time dateTime={n.publicado_em}>{data(n.publicado_em)}</time><h2>{n.titulo}</h2><p>{n.texto}</p>
      {prof && <div className="fila"><button className="botao fraco" onClick={() => setEd(n)}>Editar</button><Acao classe="perigo" confirmar={`Apagar "${n.titulo}"?`} fazer={async () => { await tabela(sb.from('noticias').delete().eq('id', n.id)); if (n.imagem_path) await sb.storage.from('noticias').remove([n.imagem_path]); await atualizar(); }}>Apagar</Acao></div>}</article>)}
    {d && d.length === qtd && <button className="botao fraco" onClick={() => setQ(qtd + 10)}>Ver mais antigas</button>}
    {ed && <Editor n={ed} fechar={() => setEd(null)} pronto={async () => { setEd(null); await atualizar(); }} />}</>;
}
function Editor({ n, fechar, pronto }: { n: Partial<N>; fechar: () => void; pronto: () => Promise<void> }) {
  const [arq, setArq] = useState<File | null>(null);
  return <Folha titulo={n.id ? 'Editar notícia' : 'Nova notícia'} fechar={fechar}><Formulario botao={n.id ? 'Salvar' : 'Publicar'} enviar={async (f) => {
    let img = n.imagem_path ?? null;
    if (arq) { const b = await reduzir(arq, 1400, false); img = `${crypto.randomUUID()}.jpg`; const { error } = await sb.storage.from('noticias').upload(img, b, { contentType: 'image/jpeg' }); if (error) throw traduzir(error); }
    const v = { titulo: f.titulo, texto: f.texto, imagem_path: img };
    await tabela(n.id ? sb.from('noticias').update(v).eq('id', n.id) : sb.from('noticias').insert(v));
    if (arq && n.imagem_path) await sb.storage.from('noticias').remove([n.imagem_path]);
    await pronto();
  }}><Campo rotulo="Título" name="titulo" maxLength={160} defaultValue={n.titulo} required /><Texto rotulo="Texto" name="texto" defaultValue={n.texto} required /><Campo rotulo={n.imagem_path ? 'Trocar imagem' : 'Imagem (opcional)'} type="file" accept="image/*" onChange={(e) => setArq(e.target.files?.[0] ?? null)} /></Formulario></Folha>;
}
