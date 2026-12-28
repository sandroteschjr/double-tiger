# Como colocar o Double Tiger no ar

Você cria as contas; a parte técnica pode ser feita pelo Claude, desde que ele tenha acesso. **Nunca envie senhas ou chaves por conversa.**

## 1. Supabase (banco e login)
1. Crie a conta em supabase.com e um projeto na região **São Paulo**. Guarde a senha do banco.
2. Na pasta do aplicativo, rode os comandos abaixo. O `CODIGO` aparece no endereço do projeto.

```bash
npx supabase login
```
```bash
npx supabase link --project-ref CODIGO
```
```bash
npx supabase db push
```
```bash
npx supabase functions deploy
```

Não use `supabase config push`: a configuração desta pasta é só para testes.

## 2. E-mails pelo Gmail da equipe
1. Na conta Google da equipe, ative a verificação em duas etapas e crie uma **senha de app**.
2. No Supabase, em Authentication, configure **SMTP**: servidor `smtp.gmail.com`, porta `465`, usuário e remetente = o Gmail, senha = a senha de app.
3. Nos modelos de e-mail, cole `supabase/templates/confirmar.html` em *Confirm signup* e `recuperar.html` em *Reset password*. **Sem isso, o código de 6 números não chega.**
4. Mantenha *Confirm email* ligado, código com **6** números e senha mínima de **8** caracteres.
5. Nos limites de envio, aumente os e-mails por hora para o dia em que os 150 alunos forem entrar.

## 3. Mercado Pago
1. Em Mercado Pago Developers, crie uma aplicação para pagamentos on-line com Pix.
2. Confira se a conta tem **chave Pix** e qual é a **taxa** para o seu CPF.
3. Em Webhooks, use `https://CODIGO.supabase.co/functions/v1/webhook-mercadopago`, marque **Pagamentos** e **Contestações** e copie a assinatura secreta. **Se o painel não salvar, pule este passo**: cada Pix já informa o endereço de aviso com um código próprio, e a rotina confere os pendentes de hora em hora (das 8h às 20h).
4. Comece com as credenciais de teste. Use as de produção só quando decidir cobrar de verdade.

## 4. Segredos do servidor
No Supabase, em Edge Functions > Secrets, cadastre:

| Nome | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | Access Token do Mercado Pago |
| `MP_WEBHOOK_SECRET` | Assinatura secreta do webhook (opcional) |
| `SEGREDO_ROTINA` | Uma senha longa inventada, só letras e números |
| `SMTP_HOST` / `SMTP_PORT` | `smtp.gmail.com` / `465` |
| `SMTP_USER` / `SMTP_PASS` | O Gmail / a senha de app |
| `APP_URL` | Endereço do aplicativo (passo 5) |

No SQL Editor, troque os dois valores e rode uma vez. Isso liga a rotina de hora em hora, das 8h às 20h:

```sql
select vault.create_secret('https://CODIGO.supabase.co', 'url_projeto');
select vault.create_secret('MESMO_VALOR_DE_SEGREDO_ROTINA', 'segredo_rotina');
```

## 5. Endereço do aplicativo
1. Numa hospedagem de site estático, como o Cloudflare Pages, conecte o repositório do GitHub. Confirme se o plano gratuito aceita o seu uso.
2. Comando de build: `npm run build`. Pasta: `out`. Node: `22`.
3. Variáveis: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_KEY` (chave **publishable**, nunca a secreta) e `NEXT_PUBLIC_GOOGLE` = `nao`.
4. No Supabase, em Authentication > URL Configuration, coloque o endereço em *Site URL* e `ENDERECO/**` em *Redirect URLs*.

## 6. Entrar com Google
1. No Google Cloud, crie um cliente OAuth do tipo aplicativo da Web, com retorno em `https://CODIGO.supabase.co/auth/v1/callback`, e publique a tela de consentimento.
2. Cole o ID e o segredo no Supabase, em Authentication > Providers > Google.
3. Mude `NEXT_PUBLIC_GOOGLE` para `sim` e publique de novo.

## 7. Primeiro gestor
Crie sua conta no aplicativo e rode no SQL Editor:

```sql
select public.tornar_gestor('seu-email');
```

Para cadastrar os telefones dos professores, rode também o conteúdo do arquivo particular `telefones-professores.sql`, que não fica no GitHub, ou digite-os em **Painel > Locais**.

Os outros professores são liberados em **Painel > Ajustes**.

## 8. Antes de avisar os alunos
- [ ] Um Android e um iPhone instalam o app, criam conta e recebem o código.
- [ ] Um Pix real de valor baixo muda sozinho para "Paga". Use **Mudar valor** numa mensalidade sua.
- [ ] A devolução desse Pix funciona.
- [ ] Um lembrete chega por e-mail.
- [ ] Os professores autorizaram mostrar os telefones (**Painel > Locais**).
- [ ] O termo de privacidade foi revisado por um advogado, e o imposto, por um contador.
- [ ] Há uma rotina de cópia de segurança do banco. Confira o que seu plano do Supabase inclui.
