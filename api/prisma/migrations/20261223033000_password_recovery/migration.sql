CREATE TABLE "recuperacoes_senha" (
  "usuarioId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "credencialHash" TEXT NOT NULL,
  "solicitadoEm" TIMESTAMP(3) NOT NULL,
  "expiraEm" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recuperacoes_senha_pkey" PRIMARY KEY ("usuarioId"),
  CONSTRAINT "recuperacoes_senha_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "recuperacoes_senha_tokenHash_key" ON "recuperacoes_senha"("tokenHash");
