import Link from 'next/link';
export default function Privacidade() {
  return <article className="prosa"><h1>Termo de privacidade</h1><p>Versão 2026-12-28. Este texto explica como a equipe Double Tiger usa seus dados neste aplicativo.</p>
    <h2>O que guardamos</h2><ul><li>Nome, foto, telefone, endereço, e-mail, data de nascimento, início no Hapkido, graduação e local de treino.</li><li>CPF somente de quem paga, porque o serviço de pagamento pede.</li><li>Mensalidades e pagamentos. Não recebemos os dados da sua conta bancária.</li></ul>
    <h2>Para que usamos</h2><ul><li>Mostrar a carteirinha e organizar as turmas.</li><li>Gerar e confirmar mensalidades por Pix.</li><li>Enviar avisos sobre cadastro, graduação e vencimento.</li></ul>
    <h2>Quem pode ver</h2><ul><li>Você, seu responsável ou quem paga por você, e os professores da equipe.</li><li>Mercado Pago, que recebe nome, e-mail, CPF e valor do pagador para gerar o Pix.</li><li>Os serviços que hospedam o aplicativo e enviam os e-mails, só para isso.</li></ul><p>Não vendemos dados nem usamos para propaganda de terceiros.</p>
    <h2>Menores de 18 anos</h2><p>O cadastro só é ativado depois que a mãe, o pai ou o responsável legal autoriza. O responsável acompanha os dados e faz os pagamentos. O menor não vê a parte financeira.</p>
    <h2>Seus direitos</h2><p>Você pode corrigir seus dados e pedir uma cópia ou a exclusão na tela Conta. Registros de pagamento podem ser mantidos pelo prazo exigido em lei.</p>
    <h2>No seu aparelho</h2><p>A carteirinha fica salva para abrir sem internet. Ao sair da conta, essa cópia é apagada.</p><Link href="/">Voltar ao aplicativo</Link></article>;
}
