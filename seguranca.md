# Acesso, permissões e segurança

## Login e permissões
- Login individual por pessoa: e-mail, senha e dois fatores. Nunca conta compartilhada.
- Permissão por módulo: Financeiro, CRM, Eventos e agenda, Produção e Relatórios. Três níveis: nenhum, ver e editar.
- Papéis padrão, com ajustes por pessoa:
  - Dono: acesso total.
  - Responsável financeiro: Financeiro e Relatórios.
  - Vendedor: CRM da própria carteira e eventos que ele fechou. Sem financeiro.
  - Produção: Eventos e Produção só dos shows para os quais foi escalada. Sem valores de cachê.
- O módulo Financeiro não aparece no menu de quem não tem permissão explícita. Não é bloqueado na tela: não existe para a pessoa.
- Delegação revogável, com registro de quem concedeu, quando e o que mudou.
- A regra de acesso é aplicada no servidor, não apenas na interface.

## Carteiras
- Carteira por vendedor: leads, contratantes, negociações e histórico. Vendedor vê só a própria carteira, inclusive na busca e nos relatórios.
- Administrador vê todas as carteiras, transfere registros entre elas (com registro) e acessa a conciliação.
- Casa ou contratante repetido pertence à carteira de quem cadastrou primeiro. Outros vendedores veem só o nome. Transferência só pelo administrador.

## Segurança
- Dois fatores com app autenticador ou chave de acesso.
- Confirmação extra para ações sensíveis: exportar a base, excluir, alterar permissões, transferir carteira e alterar dados bancários.
- Sessão com validade e bloqueio automático por inatividade.
- Alerta de login em aparelho novo.
- Registro de auditoria imutável: quem fez, quando e o quê. Visível só para o administrador.
- Criptografia em trânsito (HTTPS) e em repouso. Backup criptografado. Segredos fora do código, em variáveis de ambiente.
- Cartões e contas armazenados apenas com os últimos dígitos.
- Senha de banco nunca armazenada. Open Finance com tokens revogáveis.
- Revisão mensal de permissões e de usuários ativos. Desligamento imediato de quem sai da equipe.
- LGPD: exportação e exclusão de dados a pedido, base legal definida e prazo de retenção documentado.
- Teste de segurança e revisão de código antes de publicar.