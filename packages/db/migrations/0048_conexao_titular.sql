-- Politica de conexoes bancarias por TITULAR (comando mestre, Fase 3 / secao 13):
-- por padrao, cada titular tem 1 conexao PF e 1 PJ (duas no total). Conexoes adicionais
-- so com solicitacao e aprovacao do administrador (fase seguinte).
-- Aditiva: colunas opcionais; conexoes ja existentes ficam sem titular ate serem associadas.
ALTER TABLE "conexao_bancaria" ADD COLUMN "titular_id" uuid;
--> statement-breakpoint
ALTER TABLE "conexao_bancaria" ADD CONSTRAINT "conexao_bancaria_titular_id_usuario_id_fk" FOREIGN KEY ("titular_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "conexao_bancaria_titular" ON "conexao_bancaria" ("titular_id", "escopo");
