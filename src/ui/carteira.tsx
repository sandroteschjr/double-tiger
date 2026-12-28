import type { ReactNode } from 'react';
import { data, type Aluno } from '@/lib/sb';
import { Faixa, Foto, Selo } from './pecas';
/** A carteirinha, igual para o aluno e para o professor. `foto` troca a imagem por um botão de envio. */
export function Carteira({ a, foto }: { a: Aluno; foto?: ReactNode }) {
  return <article className="cartao" aria-label={`Carteirinha de ${a.nome}`}>
    <div className="cartao-topo">{foto || <Foto caminho={a.foto_path} nome={a.nome} />}<div><h1>{a.nome}</h1><p>{a.graduacao?.nome ?? 'Aguardando o responsável'}</p></div></div>
    <dl className="dados"><div><dt>Nascimento</dt><dd>{data(a.nascimento)}</dd></div><div><dt>Início</dt><dd>{data(a.inicio)}</dd></div>
      <div><dt>Matrícula</dt><dd>{a.matricula ? String(a.matricula).padStart(4, '0') : 'Após autorização'}</dd></div><div><dt>Situação</dt><dd><Selo s={a.status === 'ativo' ? a.situacao : a.status} /></dd></div>
      <div className="toda"><dt>Local de treino</dt><dd>{a.polo ?? 'Não informado'}</dd></div></dl>
    <Faixa g={a.graduacao} />
  </article>;
}
