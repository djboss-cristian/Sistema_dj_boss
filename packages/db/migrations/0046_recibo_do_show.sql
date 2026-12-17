-- Função 1a: Recibo em PDF ao contratante (Bloco C, Onda 2). Aditiva: nada é apagado nem renomeado.
CREATE TABLE "recibo_do_show" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "evento_id" uuid NOT NULL,
    "numero_sequencial" integer NOT NULL,
    "valor_centavos" bigint NOT NULL,
    "recebido_em" date NOT NULL,
    "data_emissao" timestamp with time zone DEFAULT now() NOT NULL,
    "cancelado_em" timestamp with time zone,
    "motivo_cancelamento" text,
    "gerado_por" uuid NOT NULL,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "recibo_do_show_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "recibo_do_show_gerado_por_usuario_id_fk" FOREIGN KEY ("gerado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "recibo_do_show_valor_centavos" CHECK ("valor_centavos" > 0),
    CONSTRAINT "recibo_do_show_numero_sequencial" CHECK ("numero_sequencial" > 0),
    CONSTRAINT "recibo_do_show_evento_sequencial_unique" UNIQUE("evento_id", "numero_sequencial")
);
--> statement-breakpoint
CREATE TRIGGER auditar_recibo_do_show AFTER INSERT OR UPDATE OR DELETE ON recibo_do_show FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- RLS: todo acesso passa pelo servidor da aplicação; a API pública do Supabase não toca esta tabela.
ALTER TABLE "recibo_do_show" ENABLE ROW LEVEL SECURITY;
