import { createClient } from '@supabase/supabase-js';

export const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321', process.env.NEXT_PUBLIC_SUPABASE_KEY || 'falta-configurar', {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export type Graduacao = { id: number; nome: string; cor: string; cor2: string | null; dan: number | null };
export type Aluno = {
  id: string; matricula: number | null; nome: string; nascimento: string; inicio: string | null; telefone: string | null; endereco: string | null; foto_path: string | null;
  status: 'aguardando_responsavel' | 'pendente' | 'ativo' | 'recusado' | 'inativo'; motivo_recusa: string | null; menor: boolean; meu: boolean; pagador_sou_eu: boolean;
  responsavel_nome: string | null; convite_email: string | null; polo_id: number | null; polo: string | null; graduacao: Graduacao | null;
  pedido: { id: number; graduacao: string; criado_em: string } | null;
  historico: { graduacao: string; status: string; motivo: string | null; em: string }[]; situacao: 'em_dia' | 'em_atraso' | 'em_analise' | null;
};
export type AlunoPainel = Aluno & { login_email: string | null; entrou: boolean; responsavel_id: string | null; responsavel_email: string | null; pagador_id: string | null;
  dia_vencimento: number | null; valor_especial: number | null; cobranca_desde: string | null; pedido_graduacao_id: number | null };
export type Contexto = {
  perfil: { id: string; nome: string; email: string; professor: boolean; gestor: boolean; termo_ok: boolean; tem_cpf: boolean };
  alunos: Aluno[]; convites: { id: string; nome: string; nascimento: string }[]; avisos_novos: number; atualizado_em: string;
};
export type Aula = { id: number; dias: number[]; inicio: string; fim: string; turma: string | null; professor: string | null; telefone: string | null };
export type Polo = { id: number; nome: string; cidade: string; endereco: string | null; mapa_url: string | null; aulas: Aula[] };

export class SemInternet extends Error { constructor() { super('Sem internet. Conecte-se e tente de novo.'); } }

/** Mensagens do banco (P0001) já vêm em português; o resto vira um texto genérico. */
export function traduzir(e: any): Error {
  const m = String(e?.message ?? e);
  if (/fetch|network|load failed/i.test(m) || (typeof navigator !== 'undefined' && !navigator.onLine)) return new SemInternet();
  if (e?.code === 'P0001') return new Error(m);
  console.error(e);
  return new Error('Não foi possível concluir. Confira os dados e tente de novo.');
}
export async function rpc<T = any>(nome: string, args?: object): Promise<T> {
  const { data, error } = await sb.rpc(nome, args);
  if (error) throw traduzir(error);
  return data as T;
}
export async function tabela<T = any>(q: PromiseLike<{ data: any; error: any }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw traduzir(error);
  return data as T;
}
export async function funcao<T = any>(nome: string, body: object): Promise<T> {
  const { data, error } = await sb.functions.invoke(nome, { body });
  if (error) {
    const r = (error as any).context;
    if (r instanceof Response) { const j = await r.json().catch(() => null); throw new Error(j?.erro ?? 'Serviço indisponível. Tente de novo em instantes.'); }
    throw traduzir(error);
  }
  return data as T;
}

export const FORMA: Record<string, string> = { pix: 'Pix', dinheiro: 'dinheiro', voucher: 'voucher' };
export const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Datas puras (AAAA-MM-DD) não passam por fuso horário. */
export const data = (d?: string | null) => {
  if (!d) return 'Não informada';
  if (d.length === 10) return d.split('-').reverse().join('/');
  return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
export const dataHora = (d: string) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const mes = (d: string) => `${MESES[+d.slice(5, 7) - 1]} de ${d.slice(0, 4)}`;
export const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
export const telefone = (t?: string | null) => t ? t.replace(/^(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3') : '';
export const centavos = (t: string) => { const n = Number(t.replace(/\./g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) ? Math.round(n * 100) : null; };
export const emReais = (c: number | null) => c === null ? '' : (c / 100).toFixed(2).replace('.', ',');
export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Reduz a imagem no próprio celular; isso também remove a localização gravada na foto. */
export async function reduzir(arq: File, max: number, quadrada: boolean): Promise<Blob> {
  const img = await createImageBitmap(arq).catch(() => { throw new Error('Não foi possível abrir esta imagem. Tente outra foto.'); });
  let [sx, sy, sw, sh] = [0, 0, img.width, img.height];
  if (quadrada) { const l = Math.min(sw, sh); sx = (sw - l) / 2; sy = (sh - l) / 2; sw = sh = l; }
  const k = Math.min(1, max / Math.max(sw, sh)); const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => b ? ok(b) : erro(new Error('Não foi possível preparar a foto.')), 'image/jpeg', .85));
}

const ARQ = 'fotos-locais';
/** Baixa um arquivo privado e guarda uma cópia no aparelho para abrir sem internet. */
export async function arquivo(balde: string, caminho: string): Promise<string | null> {
  const chave = `/_privado/${balde}/${caminho}`;
  const cx = typeof caches !== 'undefined' ? await caches.open(ARQ).catch(() => null) : null;
  const achado = await cx?.match(chave);
  if (achado) return URL.createObjectURL(await achado.blob());
  const { data: b } = await sb.storage.from(balde).download(caminho);
  if (!b) return null;
  await cx?.put(chave, new Response(b)).catch(() => {});
  return URL.createObjectURL(b);
}
export async function limparAparelho() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('dt:')) localStorage.removeItem(k);
  if (typeof caches !== 'undefined') await caches.delete(ARQ).catch(() => {});
}
export const guardar = (k: string, v: unknown) => { try { localStorage.setItem('dt:' + k, JSON.stringify(v)); } catch { /* cheio */ } };
export const lembrar = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem('dt:' + k) ?? 'null'); } catch { return null; } };

export async function listas() {
  const [polos, graduacoes] = await Promise.all([
    tabela<{ id: number; nome: string; cidade: string }[]>(sb.from('polos').select('id,nome,cidade').eq('ativo', true).order('ordem')),
    tabela<Graduacao[]>(sb.from('graduacoes').select('*').order('id'))]);
  return { polos, graduacoes };
}
