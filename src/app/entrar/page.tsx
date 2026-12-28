'use client';
import { useState } from 'react';
import Link from 'next/link';
import { sb } from '@/lib/sb';
import { Acao, Campo, Formulario } from '@/ui/pecas';

const falha = (e: any) => {
  const c = e?.code ?? '', m = String(e?.message ?? '');
  if (/fetch|network|load failed/i.test(m)) return new Error('Sem internet. Conecte-se e tente de novo.');
  const t: Record<string, string> = { invalid_credentials: 'E-mail ou senha incorretos.', otp_expired: 'Código incorreto ou vencido. Peça um novo.', weak_password: 'Use uma senha com pelo menos 8 caracteres.',
    user_already_exists: 'Já existe uma conta com este e-mail. Tente entrar.', email_exists: 'Já existe uma conta com este e-mail. Tente entrar.', same_password: 'Escolha uma senha diferente da anterior.',
    over_email_send_rate_limit: 'Muitos e-mails enviados. Aguarde alguns minutos.', over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos.', email_address_invalid: 'Confira o e-mail digitado.' };
  return new Error(t[c] ?? 'Não foi possível concluir. Tente de novo.');
};
type Modo = 'entrar' | 'criar' | 'confirmar' | 'recuperar' | 'nova';

export default function Entrar() {
  const [modo, setModo] = useState<Modo>('entrar'); const [email, setEmail] = useState(''); const [recado, setR] = useState('');
  const mudar = (m: Modo) => { setR(''); setModo(m); };
  const cEmail = <Campo key="e" rotulo="E-mail" name="email" type="email" autoComplete="email" inputMode="email" defaultValue={email} required />;
  const cCodigo = <div className="codigo"><Campo rotulo="Código de 6 números" name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required /></div>;
  const cSenha = (r: string, novo: boolean) => <Campo key={r} rotulo={r} name="senha" type="password" minLength={novo ? 8 : undefined} dica={novo ? 'Pelo menos 8 caracteres.' : undefined} autoComplete={novo ? 'new-password' : 'current-password'} required />;
  const google = process.env.NEXT_PUBLIC_GOOGLE === 'sim' && <><div className="ou">ou</div>
    <Acao classe="fraco" fazer={async () => { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } }); if (error) throw falha(error); }}>Continuar com Google</Acao></>;

  return <section className="entrada">
    <img src="/logo.webp" alt="Double Tiger" width="155" height="220" />
    {recado && <p role="status">{recado}</p>}
    {modo === 'entrar' && <><h1>Entrar</h1>
      <Formulario key="entrar" botao="Entrar" enviar={async (f) => {
        setEmail(f.email); const { error } = await sb.auth.signInWithPassword({ email: f.email, password: f.senha });
        if (error?.code === 'email_not_confirmed') { await sb.auth.resend({ type: 'signup', email: f.email }); mudar('confirmar'); return; }
        if (error) throw falha(error);
      }}>{cEmail}{cSenha('Senha', false)}</Formulario>
      <button className="link" onClick={() => mudar('recuperar')}>Esqueci minha senha</button>{google}
      <button className="botao fraco" onClick={() => mudar('criar')}>Criar conta</button></>}
    {modo === 'criar' && <><h1>Criar conta</h1><p>Alunos e responsáveis criam a própria conta.</p>
      <Formulario key="criar" botao="Criar conta" enviar={async (f) => {
        setEmail(f.email); const { data, error } = await sb.auth.signUp({ email: f.email, password: f.senha }); if (error) throw falha(error);
        if (data.user && data.user.identities?.length === 0) throw new Error('Já existe uma conta com este e-mail. Tente entrar.');
        if (!data.session) mudar('confirmar');
      }}>{cEmail}{cSenha('Crie uma senha', true)}</Formulario>{google}
      <button className="link" onClick={() => mudar('entrar')}>Já tenho conta</button></>}
    {modo === 'confirmar' && <><h1>Confirme seu e-mail</h1><p>Enviamos um código para <b>{email}</b>. Confira também a caixa de spam.</p>
      <Formulario key="confirmar" botao="Confirmar" enviar={async (f) => { const { error } = await sb.auth.verifyOtp({ email, token: f.codigo, type: 'signup' }); if (error) throw falha(error); }}>{cCodigo}</Formulario>
      <Acao classe="fraco" fazer={async () => { const { error } = await sb.auth.resend({ type: 'signup', email }); if (error) throw falha(error); setR('Novo código enviado.'); }}>Enviar outro código</Acao>
      <button className="link" onClick={() => mudar('entrar')}>Voltar</button></>}
    {modo === 'recuperar' && <><h1>Recuperar senha</h1><p>Enviaremos um código para o seu e-mail.</p>
      <Formulario key="recuperar" botao="Enviar código" enviar={async (f) => { setEmail(f.email); const { error } = await sb.auth.resetPasswordForEmail(f.email); if (error) throw falha(error); mudar('nova'); }}>{cEmail}</Formulario>
      <button className="link" onClick={() => mudar('entrar')}>Voltar</button></>}
    {modo === 'nova' && <><h1>Nova senha</h1><p>Se existir uma conta com <b>{email}</b>, o código chegará em instantes.</p>
      <Formulario key="nova" botao="Salvar nova senha" enviar={async (f) => {
        const { data: { session } } = await sb.auth.getSession(); // código já aceito numa tentativa anterior
        if (!session) { const v = await sb.auth.verifyOtp({ email, token: f.codigo, type: 'recovery' }); if (v.error) throw falha(v.error); }
        const { error } = await sb.auth.updateUser({ password: f.senha }); if (error) throw falha(error);
      }}>{cCodigo}{cSenha('Nova senha', true)}</Formulario>
      <button className="link" onClick={() => mudar('recuperar')}>Pedir outro código</button></>}
    <Link href="/privacidade/" className="link">Termo de privacidade</Link>
  </section>;
}
