'use client';
import { useState } from 'react';
import { hoje, listas, rpc, type Aluno } from '@/lib/sb';
import { Campo, Carregando, ErroTela, Escolha, Formulario, useDados } from './pecas';
import { useCtx } from './casca';

const idade = (n: string) => { const h = hoje(); return +h.slice(0, 4) - +n.slice(0, 4) - (h.slice(5) < n.slice(5) ? 1 : 0); };
export function CamposAluno({ a, l }: { a?: Partial<Aluno> & { pedido_graduacao_id?: number | null }; l: Awaited<ReturnType<typeof listas>> }) {
  return <><Escolha rotulo="Local de treino" name="polo_id" defaultValue={a?.polo_id ?? ''} required><option value="" disabled>Escolha</option>{l.polos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</Escolha>
    <Escolha rotulo="Graduação atual" name="graduacao_id" defaultValue={a?.pedido_graduacao_id ?? a?.graduacao?.id ?? ''} required><option value="" disabled>Escolha</option>{l.graduacoes.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}</Escolha></>;
}
export function Cadastro({ dependente, pronto }: { dependente: boolean; pronto: () => void }) {
  const { ctx, atualizar } = useCtx(); const { d, erro, atualizar: tentar } = useDados(listas); const [nasc, setN] = useState('');
  if (erro) return <ErroTela erro={erro} tentar={tentar} />; if (!d) return <Carregando />;
  const menor = nasc.length === 10 && idade(nasc) < 18;
  return <Formulario botao="Enviar cadastro" enviar={async (f) => { await rpc('cadastrar_aluno', { p: { ...f, dependente, consentimento: f.consentimento === 'on' } }); await atualizar(); pronto(); }}>
    <Campo rotulo={dependente ? 'Nome completo do aluno' : 'Nome completo'} name="nome" defaultValue={dependente ? '' : ctx.perfil.nome} minLength={3} required />
    <div className="dupla"><Campo rotulo="Nascimento" name="nascimento" type="date" max={hoje()} value={nasc} onChange={(e) => setN(e.target.value)} required />
      <Campo rotulo="Início no Hapkido" name="inicio" type="date" max={hoje()} required /></div>
    <CamposAluno l={d} />
    <Campo rotulo="Telefone com DDD" name="telefone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(41) 90000-0000" required />
    <Campo rotulo="Endereço" name="endereco" autoComplete="street-address" minLength={5} maxLength={200} dica="Rua, número, bairro e cidade." required />
    {!dependente && menor && <Campo rotulo="E-mail do responsável" name="responsavel_email" type="email" dica="Ele receberá um convite para autorizar o cadastro." required />}
    {dependente && <><Campo rotulo="E-mail do aluno (opcional)" name="login_email" type="email" dica="Preencha se o aluno também vai entrar no aplicativo com a própria conta." />
      <label className="marcar"><input type="checkbox" name="consentimento" required /><span>Sou responsável legal por este aluno e autorizo o uso dos dados conforme o termo de privacidade.</span></label></>}
  </Formulario>;
}
