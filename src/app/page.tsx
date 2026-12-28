'use client';
import Link from 'next/link';
import { useState } from 'react';
import { data, listas, reduzir, rpc, sb, telefone, traduzir, type Aluno } from '@/lib/sb';
import { useCtx } from '@/ui/casca';
import { Cadastro } from '@/ui/cadastro';
import { Acao, Campo, Carregando, Escolha, Faixa, Folha, Formulario, Foto, Selo, useDados } from '@/ui/pecas';

type Aberta = null | 'editar' | 'graduacao' | 'historico' | 'eu' | 'dependente' | 'corrigir';
export default function Carteirinha() {
  const { ctx, atualizar, offline } = useCtx(); const [qual, setQ] = useState(0); const [folha, setF] = useState<Aberta>(null);
  const a = ctx.alunos[qual] ?? ctx.alunos[0]; const fechar = () => setF(null);
  const temMeu = ctx.alunos.some((x) => x.meu), souMenor = ctx.alunos.some((x) => x.meu && x.menor);
  return <>
    {ctx.convites.map((c) => <section key={c.id} className="alerta calmo"><h2>Autorizar {c.nome}?</h2><p>Nascimento: {data(c.nascimento)}. Esta pessoa informou você como responsável. Ao autorizar, você confirma ser responsável legal, aceita o uso dos dados conforme o <Link href="/privacidade/">termo</Link> e fará os pagamentos.</p>
      <div className="fila"><Acao fazer={async () => { await rpc('responder_convite', { p_convite: c.id, p_aceito: true }); await atualizar(); }}>Autorizar</Acao>
        <Acao classe="fraco" fazer={async () => { await rpc('responder_convite', { p_convite: c.id, p_aceito: false }); await atualizar(); }}>Recusar</Acao></div></section>)}
    {ctx.alunos.length > 1 && <div className="fichas" role="group" aria-label="Escolher aluno">{ctx.alunos.map((x, i) => <button key={x.id} aria-pressed={x === a} onClick={() => setQ(i)}>{x.nome.split(' ')[0]}</button>)}</div>}
    {a && <Cartao a={a} abrir={setF} offline={offline} />}
    {!a && <section className="prosa"><h1>Olá, {ctx.perfil.nome.split(' ')[0]}</h1><p>{ctx.perfil.professor ? 'Você ainda não tem carteirinha de aluno. Se também treina, faça seu cadastro.' : 'Para ter sua carteirinha, conte quem vai treinar.'}</p></section>}
    {!offline && !souMenor && <section className={a ? 'bloco' : 'prosa'}>
      {!temMeu && <button className={a ? 'botao fraco' : 'botao'} onClick={() => setF('eu')}>{a ? 'Eu também treino' : 'Eu vou treinar'}</button>}
      {(!a || ctx.alunos.some((x) => !x.meu)) && <button className="botao fraco" onClick={() => setF('dependente')}>{a ? 'Cadastrar outro menor' : 'Sou responsável por um menor'}</button>}
      {a && temMeu && !ctx.alunos.some((x) => !x.meu) && <button className="link" onClick={() => setF('dependente')}>Cadastrar um filho ou menor sob sua responsabilidade</button>}</section>}
    {(folha === 'eu' || folha === 'dependente') && <Folha titulo={folha === 'eu' ? 'Meu cadastro' : 'Cadastro do menor'} fechar={fechar}><Cadastro dependente={folha === 'dependente'} pronto={fechar} /></Folha>}
    {folha === 'corrigir' && <Folha titulo="Corrigir cadastro" fechar={fechar}><Cadastro dependente={!a.meu} corrigir={a} pronto={fechar} /></Folha>}
    {folha === 'editar' && <Editar a={a} fechar={fechar} />}{folha === 'graduacao' && <Pedir a={a} fechar={fechar} />}
    {folha === 'historico' && <Folha titulo="Histórico de graduação" fechar={fechar}><ul className="lista">{a.historico.map((h, i) => <li key={i}><div className="linha"><b>{h.graduacao}</b><span>{h.status === 'aprovado' ? 'Aprovada' : 'Recusada'}</span></div><span className="fraco-t">{data(h.em)}{h.motivo ? `. ${h.motivo}` : ''}</span></li>)}</ul></Folha>}
  </>;
}

function Cartao({ a, abrir, offline }: { a: Aluno; abrir: (x: Aberta) => void; offline: boolean }) {
  const { atualizar } = useCtx(); const ativo = a.status === 'ativo';
  return <>
    {a.situacao === 'em_atraso' && a.pagador_sou_eu && <section className="alerta"><h2>Mensalidade em atraso</h2><Link href="/pagamento/" className="botao">Pagar agora</Link></section>}
    <article className="cartao" aria-label={`Carteirinha de ${a.nome}`}>
      <div className="cartao-topo">{offline ? <Foto caminho={a.foto_path} nome={a.nome} /> : <TrocarFoto a={a} />}<div><h1>{a.nome}</h1><p>{a.graduacao?.nome ?? 'Graduação aguardando aprovação'}</p></div></div>
      <dl className="dados"><div><dt>Nascimento</dt><dd>{data(a.nascimento)}</dd></div><div><dt>Início</dt><dd>{data(a.inicio)}</dd></div>
        <div><dt>Matrícula</dt><dd>{a.matricula ? String(a.matricula).padStart(4, '0') : 'Após aprovação'}</dd></div><div><dt>Situação</dt><dd><Selo s={ativo ? a.situacao : a.status} /></dd></div>
        <div className="toda"><dt>Local de treino</dt><dd>{a.polo ?? 'Não informado'}</dd></div></dl>
      <Faixa g={a.graduacao} />
    </article>
    {a.status === 'pendente' && <p>Um professor vai conferir o cadastro. Você verá o resultado aqui e nos avisos.</p>}
    {a.status === 'recusado' && <section className="alerta"><h2>Cadastro recusado</h2><p>{a.motivo_recusa}</p><button className="botao" onClick={() => abrir('corrigir')}>Corrigir e enviar de novo</button></section>}
    {a.status === 'aguardando_responsavel' && <section className="alerta calmo"><h2>Falta a autorização do responsável</h2><p>{a.convite_email ? <>O convite foi enviado para <b>{a.convite_email}</b>. O responsável deve criar uma conta com este e-mail.</> : 'O convite foi recusado. Envie outro.'}</p>
      {!offline && <Formulario botao="Enviar novo convite" enviar={async (f) => { await rpc('trocar_convite', { p_aluno: a.id, p_email: f.email }); await atualizar(); }}><Campo rotulo="E-mail do responsável" name="email" type="email" defaultValue={a.convite_email ?? ''} required /></Formulario>}</section>}
    {a.pedido && ativo && <p><Selo s="pendente" /><br />Pedido para {a.pedido.graduacao}, feito em {data(a.pedido.criado_em)}.</p>}
    {!offline && ativo && <div className="fila"><button className="botao fraco" onClick={() => abrir('editar')}>Editar dados</button>{!a.pedido && <button className="botao fraco" onClick={() => abrir('graduacao')}>Pedir graduação</button>}</div>}
    {a.historico.length > 0 && <button className="link" onClick={() => abrir('historico')}>Ver histórico de graduação</button>}
  </>;
}

/** A própria foto da carteirinha é o botão: tocar abre a câmera ou a galeria. */
function TrocarFoto({ a }: { a: Aluno }) {
  const { atualizar } = useCtx(); const [ocupado, setO] = useState(false); const [erro, setE] = useState('');
  const enviar = async (arq?: File) => {
    if (!arq) return; setO(true); setE('');
    try {
      const b = await reduzir(arq, 600, true), foto = `${a.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from('fotos').upload(foto, b, { contentType: 'image/jpeg' }); if (error) throw traduzir(error);
      await rpc('editar_aluno', { p_id: a.id, p_nome: a.nome, p_telefone: a.telefone ?? '', p_foto: foto });
      if (a.foto_path) await sb.storage.from('fotos').remove([a.foto_path]);
      await atualizar();
    } catch (e) { setE((e as Error).message); } finally { setO(false); }
  };
  return <div><label className="trocar-foto"><Foto caminho={a.foto_path} nome={a.nome} /><span role="status">{ocupado ? 'Enviando…' : a.foto_path ? 'Trocar foto' : 'Colocar foto'}</span>
    <input type="file" accept="image/*" disabled={ocupado} aria-label={a.foto_path ? 'Trocar foto' : 'Colocar foto'} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ''; }} /></label>
    {erro && <p role="alert">{erro}</p>}</div>;
}
function Editar({ a, fechar }: { a: Aluno; fechar: () => void }) {
  const { atualizar } = useCtx();
  return <Folha titulo="Editar dados" fechar={fechar}><Formulario botao="Salvar" enviar={async (f) => {
    await rpc('editar_aluno', { p_id: a.id, p_nome: f.nome, p_telefone: f.telefone, p_foto: a.foto_path, p_endereco: f.endereco });
    await atualizar(); fechar();
  }}>
    <Campo rotulo="Nome completo" name="nome" defaultValue={a.nome} minLength={3} required /><Campo rotulo="Telefone" name="telefone" type="tel" defaultValue={telefone(a.telefone)} required /><Campo rotulo="Endereço" name="endereco" autoComplete="street-address" defaultValue={a.endereco ?? ''} minLength={5} maxLength={200} dica="Rua, número, bairro e cidade." required />
    <p className="fraco-t">Para corrigir nascimento, início ou local, fale com seu professor.</p></Formulario></Folha>;
}
function Pedir({ a, fechar }: { a: Aluno; fechar: () => void }) {
  const { atualizar } = useCtx(); const { d } = useDados(listas); const acima = d?.graduacoes.filter((g) => g.id > (a.graduacao?.id ?? 0));
  return <Folha titulo="Pedir nova graduação" fechar={fechar}>{!acima ? <Carregando /> : <Formulario botao="Enviar pedido" enviar={async (f) => { await rpc('pedir_graduacao', { p_aluno: a.id, p_graduacao: +f.g }); await atualizar(); fechar(); }}>
    <p>A carteirinha só muda depois que um professor aprovar.</p><Escolha rotulo="Nova graduação" name="g" required>{acima.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</Escolha></Formulario>}</Folha>;
}
