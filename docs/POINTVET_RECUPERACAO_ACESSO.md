# Recuperação de acesso administrativo — 23/12/2026
- Link "Esqueci minha senha" no login administrativo, página pública de solicitação e redefinição.
- Migração exclusivamente aditiva: uma tabela de recuperação por usuário. Token aleatório de 256 bits, armazenado somente como hash, validade de 15 minutos; URL HTTPS de origem fixa e token no fragmento. Requisições repetidas não invalidam link ainda válido. Resposta genérica e processamento assíncrono, limite por IP e por conta.
- Confirmação de senha, limite compatível com bcrypt, consumo transacional único, isolamento pela conta, revogação de sessões e de alterações de e-mail pendentes. Login e alterações de credenciais sincronizados com recuperação. Não altera permissões, empresas, cadastros ou portal.
- Envio via configuração Resend existente; mensagem de alteração posterior. Nenhuma senha ou link deve ser enviado em chat, GitHub ou logs.
- Testes sintéticos de recuperação/concorrência/expiração/sessões e interface desktop/mobile antes de publicar. Não executar recuperação com conta real em testes. Usuário solicitou publicação após testes.
