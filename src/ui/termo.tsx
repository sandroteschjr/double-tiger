'use client';
import Link from 'next/link';
import { rpc, sb } from '@/lib/sb';
import { Campo, Formulario } from './pecas';
export function Termo({ nome, pronto }: { nome: string; pronto: () => Promise<void> }) {
  return <section className="entrada"><h1>Falta pouco</h1><p>Confirme seu nome e como seus dados serão usados.</p>
    <Formulario botao="Continuar" enviar={async (f) => { await rpc('aceitar_termo', { p_nome: f.nome }); await pronto(); }}>
      <Campo rotulo="Seu nome completo" name="nome" defaultValue={nome} autoComplete="name" minLength={3} required />
      <label className="marcar"><input type="checkbox" required /><span>Li e aceito o <Link href="/privacidade/" target="_blank">termo de privacidade</Link>.</span></label>
    </Formulario>
    <button className="link" onClick={() => sb.auth.signOut({ scope: 'local' })}>Sair desta conta</button></section>;
}
