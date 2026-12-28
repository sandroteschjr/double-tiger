# Aplicativo Double Tiger: projeto para aprovação

Versão 3, de 27/12/2026: Mercado Pago somente com Pix, sem multa e professores do CTDT Pinhais atualizados. Aprovado; aplicativo construído em 28/12/2026. Publicação: ver PUBLICAR.md.
**[Você]** = decisão sua. **[Proposta]** = sugestão minha, que você pode mudar.

## 1. Objetivo
Os cerca de 150 alunos pagam a mensalidade pelo celular, e os professores veem quem está em dia sem conferir comprovantes à mão. O app também traz carteirinha, locais de treino e notícias.

**Fora desta versão:** lojas Apple/Google, cartão de crédito e cobrança automática, controle de presença, venda de produtos, chat e nota fiscal.

**Não pode acontecer:** cobrar duas vezes o mesmo mês, marcar como pago sem confirmação, ou um aluno ver dados de outro.

## 2. Acessos
| Acesso | O que pode fazer |
|---|---|
| **Aluno** [Você] | Vê só as próprias informações |
| **Responsável** [Você] | Paga pelos filhos menores e acompanha um ou mais filhos |
| **Professor** [Você] | Vê tudo: alunos, pagamentos, graduações, locais e notícias |

- Quem é professor e também treina alterna entre os dois acessos na mesma conta. [Proposta]
- Ninguém se cadastra como professor. Um professor já autorizado libera o acesso; a primeira conta é liberada na instalação. [Proposta]
- Só gestores mudam valores, estornam e liberam outros professores. Os demais professores veem tudo. [Proposta]

## 3. Cadastro
1. A pessoa entra com e-mail e senha ou com Google. [Você]
2. Informa nome, foto, nascimento, início no Hapkido, graduação, polo e contato.
3. Um professor confere e aprova. Só então a graduação aparece e a mensalidade começa. [Proposta]

O CPF do pagador é pedido apenas antes do primeiro pagamento, para identificar o pagador no Mercado Pago.

**Menores de 18 anos**
- Têm login próprio. [Você]
- O menor informa o e-mail do responsável, que cria a conta, aceita o consentimento e fica vinculado. Um professor confere o vínculo. Até lá, o cadastro do menor fica limitado. [Proposta]
- Na aba Pagamento, o menor vê apenas "O pagamento é feito pelo seu responsável", sem valores nem botão. [Proposta]
- Criança sem e-mail pode usar o app pela conta do responsável. [Proposta]

## 4. Telas
Barra fixa embaixo: **Carteirinha, Treinos, Notícias, Pagamento**. Fundo preto (#241F21), destaque laranja (#E97A25), textos brancos, logo original.

```
+------------------------------+
|  [logo]   DOUBLE TIGER       |
|  +------+  Nome do aluno     |
|  | foto |  Faixa Verde       |
|  +------+  Matrícula 0001    |
|  Nascimento   dd/mm/aaaa     |
|  Início       dd/mm/aaaa     |
|  Polo         CTDT Pinhais   |
|  Situação     EM DIA         |
|  [ Pedir nova graduação ]    |
+------------------------------+
| Carteirinha Treinos Notícias Pagamento |
+------------------------------+
```

### Carteirinha
- Nome, nascimento, início e graduação [Você], além de foto, matrícula, polo e situação, do pedido original.
- O aluno edita nome, foto e contatos.
- Nova graduação fica "aguardando aprovação" até a decisão do professor, com histórico.
- Com atraso, aparece um aviso com botão para pagar. Para menor, o botão aparece só ao responsável.

**Graduações em ordem** [Você]: Branca, Cinza, Amarela, Laranja, Verde, Azul, Marrom, Vermelha, Vermelha e Preta, Preta 1º Dan até Preta 10º Dan.

### Treinos
Lista por cidade, com horários, professor, botão do WhatsApp e botão do mapa. Dados na seção 8.

### Notícias
Imagem, título, texto e data, da mais recente para a mais antiga. Só professores publicam, editam e apagam.

### Pagamento
Mensalidade atual (valor, vencimento e situação), botão **Pagar com Pix** (QR Code e copia e cola) e histórico.

### Painel do professor
Alunos e responsáveis, cadastros e graduações a aprovar, locais, notícias, planos, lista em dia/atrasado com filtro por polo e total recebido no mês.

## 5. Mensalidade
- **Individual:** R$ 100 por mês. [Você]
- **Família:** R$ 80 por pessoa. [Você] Vale a partir de 2 pessoas com o mesmo pagador, em uma única cobrança (2 pessoas = R$ 160). [Proposta]
- **Vencimento:** dia 10 para todos, com exceção individual. [Proposta]
- **Atraso:** sem multa e sem juros. [Você] O valor continua o mesmo; só a situação muda para "em atraso" no dia seguinte ao vencimento.
- **Primeiro mês:** a cobrança começa no primeiro vencimento depois da aprovação, sem taxa de matrícula. [Proposta]
- O valor pode ser ajustado por aluno, inclusive bolsa.
- **Lembretes:** 3 dias antes, no dia, e 3 e 10 dias depois. [Você] No app e por e-mail.

**Como o pagamento funciona**
- A mensalidade é criada e controlada pelo app, uma por pagador e mês. Os vencimentos e atrasos são calculados pelo app.
- **Pix:** o QR Code e o copia e cola são gerados quando a pessoa toca em Pagar, pois têm validade (24 horas por padrão). Se vencerem, o app gera outro para a mesma mensalidade.
- **Somente Pix.** [Você] Não há cartão nem débito automático: a pessoa paga cada mês, avisada pelos lembretes.

**Evitar cobrança dupla**
- Enquanto houver um Pix válido da mensalidade, o app mostra o mesmo código em vez de criar outro.
- Mensalidade paga não gera novo Pix.
- Se ainda assim entrarem dois pagamentos do mesmo mês, o segundo aparece no painel para o gestor devolver.
- Mudança no grupo familiar vale a partir da próxima cobrança.

**Confirmação**
- Ao receber um aviso, o servidor confere a assinatura de segurança e consulta o pagamento direto no Mercado Pago. Só marca como paga se estiver aprovado, com valor e mensalidade corretos.
- Avisos repetidos não criam registros repetidos. Uma conferência diária cobre avisos perdidos.
- Devolução e contestação de Pix aparecem no painel e tiram a mensalidade de "paga". Mensalidade cancelada não conta como atraso.
- Dinheiro em mãos é aceito durante a transição, registrado por gestor, com nome e data, separado do que foi pago pelo app. É a única exceção à confirmação automática. [Proposta]

## 6. Tecnologia e alternativas
**Aplicativo**
- **Next.js + Supabase [escolha proposta no seu pedido]:** permissões garantidas no banco e bom encaixe para famílias e relatórios.
- **Firebase:** menos prático para mensalidades e relatórios.
- **App nas lojas:** custo e aprovação das lojas sem necessidade agora.

**Serviço de pagamento: Mercado Pago, em conta de CPF** [Você]
| Serviço | Pix de R$ 100 | Observação |
|---|---|---|
| **Mercado Pago (escolhido)** | cerca de R$ 0,99 | Menor taxa de Pix entre os três |
| Efí | cerca de R$ 1,19 | Alternativa mais próxima em custo |
| Asaas | cerca de R$ 1,59 a R$ 2,15 | Multa e juros prontos, que não serão usados |

Taxas vistas em buscas em 27/12/2026. Conferir no painel da conta. A parte de pagamento ficará isolada para permitir troca futura.

**Endereço e e-mail sem domínio**
- O app usa um endereço gratuito do serviço de hospedagem. Um domínio pode ser ligado depois.
- Hospedagem candidata: Cloudflare, a confirmar para uso comercial. O plano gratuito da Vercel não permite uso comercial.
- E-mails saem de uma conta Gmail da equipe. O envio embutido do Supabase não atende alunos.
- Sem internet, abrem a carteirinha e os treinos já carregados, com a data da última atualização. Login, notícias novas e pagamento exigem internet.

## 7. Segurança e privacidade
- Permissões conferidas no servidor e no banco; fotos em área privada.
- Chave do Mercado Pago somente no servidor.
- Consentimento do responsável registrado com data e versão do texto.
- Aluno pode pedir correção ou exclusão; registros financeiros ficam pelo prazo legal.
- Alterações de valor, graduação e acesso ficam registradas com autor e data.
- Dados salvos no celular são apagados ao sair da conta.

## 8. Locais de treino [Você]
### Pinhais
**CTDT** · https://maps.app.goo.gl/wiAfiCiwUhaGJwpy6
- Prof. Abraão · Seg, qua, sex: 8:30–10:00 · Sáb: 9:30–11:00
- Mestre Igor · Ter, qui: 19:30–21:30
- Prof. Israel · Seg, qua, sex: 20:00–21:00 · Sáb: 16:00–18:00

**Academia Movimento do Corpo** · https://maps.app.goo.gl/7uJUFmWV5Kksjwx87
- Prof. Sandro · Ter, qui: 20:00–21:00 e 21:00–22:00

### Piraquara
**CTDT Centro Piraquara** · https://maps.app.goo.gl/82LvNNixpoZRSGCD6
- Mestra Grayce · Ter, qui: 18:30–20:00 (Kids)
- Prof. Gabi · Seg, qua, sex: 18:00–19:30 e 19:30–21:00

**Comunidade Cristã Portas Abertas (CCPA)** · https://maps.app.goo.gl/UYyJeKBR3Apkptc99
- Prof. Robert · Ter, qui: 19:30–21:00

**CTDT Guarituba** · https://maps.app.goo.gl/CBzHz1hUPDq1f7MYA
- Mestre Hernany · Seg, qua: 19:30–21:00
- Prof. Robert · Ter, qui, sáb: 19:30–21:00

**Primeira Igreja Batista em Piraquara (PIB)** · https://maps.app.goo.gl/aXtWrH9QG9PQAs7dA
- Prof. Gabi · Ter, qui: 19:00–20:00

**1ª Igreja Quadrangular Piraquara (1 IEQ)** · https://maps.app.goo.gl/Dnwp4mSWgvhvD4eBA
- Prof. Bruno · Seg, sex: 19:30–21:00

**Igreja Universal do Reino de Deus** · https://maps.app.goo.gl/Jp1wb9gBtbGpCKrN7
- Prof. Bruno · Sáb: 15:00–16:00

### Curitiba
**Arena Paraná Combate (Ginásio Tarumã)** · https://maps.app.goo.gl/3vgW5YywkBNJyoi59
- Mestre Eduardo · Ter, qui: 19:30–21:00

**Igreja Noah** · https://maps.app.goo.gl/GwBKd83B6JyvpZHm9
- Prof. Erick · Seg, sex: 19:00–20:00

**Conferir:**
- Prof. Mireille, estava na primeira lista do CTDT Pinhais e ficou sem horário. Continua na equipe do local?
- Telefones de Abraão, Israel e Hernany, se forem aparecer.
- Endereços por escrito: recebi só os links do mapa.
- Se os professores concordam em mostrar o telefone aos alunos. Até a confirmação, os números ficam ocultos.

## 9. Etapas
| Etapa | Pronta quando |
|---|---|
| 1. Base | O app instala em Android e iPhone; login por e-mail e Google, recuperação de senha, acessos e quatro abas funcionam |
| 2. Alunos | Cadastro, aprovação, responsável, consentimento, carteirinha e graduação funcionam; um aluno não acessa dados de outro |
| 3. Pagamentos (ambiente de testes) | Pix, código vencido, família, atraso, devolução, contestação, avisos repetidos e lembretes foram testados sem duplicar cobrança |
| 4. Conteúdo | Os 10 locais e as notícias aparecem e podem ser editados |
| 5. Finalização | Filtros, total do mês, revisão de segurança, cópia de segurança e publicação |

Cada etapa termina com testes, demonstração e sua aprovação. A chave real do Mercado Pago só entra com sua autorização.

## 10. Ainda a confirmar no Mercado Pago
Antes da etapa 3:
- Taxa do Pix e limite de recebimento em conta de CPF.
- Avisos de devolução e contestação, e como são reenviados.
- Como testar Pix no ambiente de testes.
- Se é preciso ter chave Pix cadastrada na conta.

Com contador: imposto sobre os recebimentos em CPF, estimados em R$ 12 mil a R$ 15 mil por mês (150 alunos a R$ 80 ou R$ 100).
