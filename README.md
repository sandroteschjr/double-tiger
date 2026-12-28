# Double Tiger

Aplicativo da equipe: carteirinha, treinos, notícias e mensalidade por Pix.

- **Telas:** Next.js exportado como site estático instalável (`src/`).
- **Banco, login, fotos e regras:** Supabase (`supabase/migrations/`). As permissões são conferidas no banco.
- **Servidor:** quatro funções em `supabase/functions/`: `criar-pix`, `webhook-mercadopago`, `gestor-mensalidade` e `rotina`.

Para colocar no ar, siga **PUBLICAR.md**.

## Rodar no computador
Requer Node 22 e Docker.

```bash
npm install && npx supabase start
```

Copie `.env.exemplo` para `.env.local` e preencha com os dados de `npx supabase status`. Depois:

```bash
npm run build && npm run servir
```

## Testes
Usam só o Supabase local e um Mercado Pago simulado. O teste de telas precisa do Playwright e do app servido em outra janela.

```bash
npm run teste:banco && npm run teste:pagamento && npm run teste:email && npm run teste:telas
```
