# PointVet — PLANO MESTRE DE ENTREGA OPERACIONAL ATÉ 30/12/2026
**Versão:** 1.0 | **Aprovado como diretriz de prazo pelo proprietário:** 11/11/2026 | **Status:** EM EXECUÇÃO

> **PRAZO MÁXIMO INEGOCIÁVEL: 30/12/2026. META INTERNA DE ENTRADA EM OPERAÇÃO: 23/12/2026.** De 24 a 29/12 são reservados para contingências e correções; 30/12 não é data para começar a desenvolver. O prazo é uma meta obrigatória de gestão, **não uma promessa de sucesso técnico sem aceite**. Risco de atraso deve ser reportado imediatamente, com redução explícita de escopo não essencial.


## ATUALIZAÇÃO URGENTE — 14/12/2026 — PLANO DE RECUPERAÇÃO (PREVALECE SOBRE DATAS DE NOVEMBRO)

**Situação real em 14/12:** somente **16 dias corridos** até 30/12. Os marcos de novembro e de 06–13/12 abaixo **já venceram e NÃO podem ser considerados concluídos por decorrência do tempo**. O congelamento de funcionalidades planejado para 14/12 começa **agora**. Esta atualização substitui o cronograma de execução histórico; os critérios de integridade, segurança e aceite continuam em vigor. Os SHAs comerciais observados são os últimos confirmados no Railway, não prova de todos os fluxos homologados.

**Meta de go-live assistido:** 23/12 **somente se os fluxos P0/P1 estiverem aceitos**; caso não estejam, executar decisão de escopo e plano de contingência antes de 23/12, sem declarar uma entrega falsa. Prazo máximo obrigatório de gestão: 30/12. Não sacrificar segurança do banco, tributação legal ou segregação financeira para simular conformidade com a data.

### Nova sequência operacional (prazo de corte)
| Datas | Entrega verificável, não apenas código |
| --- | --- |
| **14–15/12** | Publicar atalho de diagnóstico read-only do piloto no painel; obter relatório de caixas/permissões dos dois CNPJs; inventariar P0/P1 reais por módulo e tratar apenas falhas bloqueantes. Fixar release de API/admin e registrar ambiente/backup atual, sem repetir drills já aprovados sem justificativa. |
| **16–18/12** | **PDV e estoque:** operador + supervisor testam comanda mista, remoção, checkout manual declarativo com *allowlist só Pet King*, caixa separado, venda e estorno controlados; conferem estoque e relatórios de cada CNPJ. Sem caixa/supervisor/aceite, manter checkout conjunto desligado e documentar solução manual temporária. |
| **19–21/12** | **Consultório + Banho e Tosa + agenda:** executar fluxo real cadastro/tutor/pet → consulta/serviço → comanda → caixa; agendamento → OS/banho e tosa → comanda → caixa. Corrigir somente P0/P1. Testar credenciais/permissões de atendente/veterinário/tosador. |
| **22–23/12** | **Financeiro, relatórios e release candidata:** reconciliar uma amostra de vendas, cancelamentos, saldo e estoque por empresa; testar login/portal básico e isolamento de organização. Decidir go-live assistido com aceite escrito de cada operação-chave. |
| **24–26/12** | **Janela curta de recuperação:** exclusivamente P0/P1 e regressões; sem funções novas. Fiscal e procedimentos operacionais externos claramente documentados. |
| **27–29/12** | **Contingência final:** estabilidade, backups/alertas, checklist de suporte e aceites pendentes, correção de incidentes, rollback e documentação do que foi excluído da primeira operação. |
| **30/12** | **Prazo máximo:** registro do que está efetivamente operacional e aceite do proprietário/operadores; eventuais itens não bloqueantes explicitamente movidos para backlog 2027. |

### Sequenciamento e regra de corte
1. **P0 inegociáveis:** integridade, duplicação ou perda de venda, mistura entre CNPJs/tenants, estoque incorreto, pagamento repetido, acesso indevido, banco/backup comprometido. Bloquear fluxo defeituoso até correção.
2. **P1 obrigatórios para operação mínima da Pet King:** clientes/pets, consultório, banho e tosa, agenda essencial, comanda, PDV, estoque, recebimento manual, caixa, relatório mínimo por CNPJ, login e perfis de equipe.
3. **Adiar P2 de forma explícita:** automações comerciais, motor fiscal próprio, onboarding comercial self-service, dashboards sofisticados, banco/PSP/maquininha, melhorias cosméticas; seguir regras fiscais externas vigentes. O portal tutor e onboarding de outro tenant passam por verificação básica de isolamento, não impedem a operação clínica se o fluxo de balcão tiver alternativa segura.
4. **Não criar novos motores**: reaproveitar o checkout homologado, a agenda e as OS existentes. Um bug repetido deve gerar correção e teste de regressão, não outra fase documental.
5. **Liberar somente depois de provas reais**: CI/isolamento + smoke Railway + execução pelo operador + aceite no GitHub. A falta de habilitação de checkout conjunto na Pet King permanece bloqueio de aceite, embora código e CI já estejam verdes.
6. **Cadência diária**: cada interação de trabalho deve registrar na [Issue #39](https://github.com/isaquesan7/sistema-pet/issues/39) o que mudou, próximo P0/P1, dono/operador do aceite e risco em dias. Nenhuma suposição de trabalho em segundo plano.

**Linha-base verificada em 14/12/2026:** Railway API **online**, commit `0118a7d4554b2d7387048ee11fda74f5460bf45a`; Admin **PUBLICADO SUCCESS**, commit `5aedbc14dd9dfbe47cfd40804c6c762dbeb63662`, deployment `b04e3938-c243-4628-afec-e252370b1b76`, com healthcheck aprovado e botão **Verificar piloto do PDV** na central. Postgres e portal online, zero alertas críticos e zero deploys pendentes. Nenhuma variável de checkout conjunto manual habilitada na API; **venda conjunta real ainda não homologada**. Documentos/roadmap de novembro são históricos e não validam automaticamente os fluxos clínicos ou de banho e tosa.

---

## 1. Entrega que conta como "operacional"
O PointVet deverá estar em operação diária na **Pet King**, com dois CNPJs segregados financeiramente, cobrindo:
1. **Cadastros e acesso:** login, organizações, CNPJs, usuários, cargos/permissões, clientes, pets e catálogo.
2. **PDV inteligente:** central única de comandas; incluir/remover itens dos dois CNPJs com autorização; cancelados não aparecem nas telas (histórico auditável mantido); serviços inteiros e vinculados ao tutor/pet; produtos fracionáveis/granel, estoque, venda, caixa, cancelamento e fechamento conjunto sem duplicidade; receita/caixa/estoque/relatórios por CNPJ. Pagamentos declarados pelo atendente, sem integração bancária/TEF/PSP.
3. **Consultório:** fila/atendimentos, prontuário, histórico, vacinação, exames, prescrições, procedimentos, anexos/documentos disponíveis e envio correto de serviços à comanda.
4. **Banho e tosa:** agenda, check-in, ordem de serviço, execução/conclusão, funcionários, consumo de pacotes e integração à mesma comanda.
5. **Estoque e produtos:** entradas, inventário, ajustes, lotes/validades, custo/preço e baixa/estorno coerentes por empresa.
6. **Financeiro:** contas a pagar/receber, fiado/créditos de cliente, caixa, recebimentos declarados, estorno, fluxo de caixa e conferência por CNPJ.
7. **Agenda, relatórios e portal:** agendamentos sem conflito, indicadores gerenciais por empresa/consolidados, exportação básica e consulta/agendamento pelo cliente.
8. **SaaS e operação:** criação de segundo tenant de teste sem acesso aos dados Pet King, planos/permissões, recuperação de conta, backup/restore, monitoramento, logs de auditoria e procedimento de suporte.

**O que NÃO bloqueia o marco de 23/12:** integração com maquininhas, PSP, bancos e conciliação bancária automática; motor próprio de NF-e/NFC-e/NFS-e ou integração com emissor; aplicativo nativo; automações complexas de marketing; relatórios avançados e assinatura online automatizada da plataforma. **Importante:** obrigações fiscais e contábeis continuam existindo e devem ser atendidas por procedimento externo adequado até haver motor fiscal oficial.

## 2. Situação-base verificada em 11/11/2026
- Railway Pet King DEV, ambiente production: API, admin, portal e PostgreSQL **online**; backup/alerta por workers existentes. Serviço online **não comprova fluxo completo aceito**.
- M.5.75: catálogo/gestão mult CNPJ e ocultação de cancelados implementados, CI verde em 29/10; API/admin implantados com SHA `cc0158c44799471a27334710eb400f7e6133a41a` naquela data, mas **validação humana do fluxo e desbloqueio financeiro unificado ainda não registrados**.
- Existe **checkout manual unificado com gate explícito** por organização e empresas; não ativar globalmente. Release/PR #38 DRAFT, PR #36 fundação DRAFT e outras PRs legadas ainda não integradas à main. Evitar deploy automático acidental de main e reconciliação destrutiva.
- `ROADMAP_SAAS.md` lista vários módulos "concluídos" do ponto de vista de implementação. Para este plano, considerar **PENDENTE DE ACEITE OPERACIONAL** até testes reais comprovarem ponta a ponta.
- Risco: escopo amplo e poucas semanas. A estratégia será **integrar + corrigir o já implementado**, sem perpetuar etapas de auditoria ou refazer testes aprovados sem motivo.

## 3. Calendário fechado e resultados por semana

| Janela | Prioridade | Resultado exigido / critério de saída |
| --- | --- | --- |
| **11–15/11** | **S0 — inventário, estabilização e congelamento do MVP** | Matriz módulos x operações x status real; registrar bugs P0/P1 e dono; conferir release do Railway x GitHub; validar PDV M.5.75 em navegador; confirmar opções da Pet King e caminho de liberação manual; listar fluxos de teste. **Não iniciar novas funções P2.** |
| **16–22/11** | **S1 — PDV inteligente + estoque** | Comanda única com dois CNPJs, catálogo cruzado, inclusão/remoção, pagamentos declarados de uma compra mista com venda/caixa/baixa por CNPJ, estorno auditável, granel, lotes, fiado, relatórios básicos; testes de replay e falta de estoque; **aceite do operador do PDV até 22/11**. |
| **23–29/11** | **S2 — Consultório + Banho e Tosa** | Cliente/pet → consulta/procedimento/receita/histórico → comanda → caixa; agenda → banho/tosa/OS/pacote → mesma comanda → conclusão. Perfis distintos de atendente e veterinário testados. **Dois fluxos completos e aceitos até 29/11.** |
| **30/11–06/12** | **S3 — Agenda, pacotes e financeiro** | Calendários sem conflito, pacotes com consumo/saldo, vendas e cancelamentos refletidos no financeiro, contas, créditos, caixa e fechamento por CNPJ; correção de divergências entre PDV e financeiro. **Conciliação gerencial de amostra por empresa até 06/12.** |
| **07–13/12** | **S4 — Relatórios, portal e SaaS** | Relatórios essenciais, exportações, portal tutor (acesso e agendamento), onboarding de uma **organização fictícia independente**, planos, cargos, permissões, backup/monitoramento e erros visíveis com recuperação; revisão LGPD/acesso. **Sem cruzamento de tenant até 13/12.** |
| **14–20/12** | **S5 — homologação integrada e release candidate** | Testes E2E entre módulos, regressão, acessibilidade mínima, performance aceitável, restauração verificável, erro/rollback e aceite dos operadores em Pet King. **Congelamento de novas funcionalidades em 14/12; RC e aceite até 20/12.** |
| **21–23/12** | **S6 — entrada em operação assistida** | Implantar release pinada, revisar banco e saúde, testar comanda/venda/estorno/consultório/banho/agenda/caixa, acompanhar usuários reais e registrar aceite. **Meta oficial: PointVet operacional em 23/12.** |
| **24–29/12** | **Reserva / contingência** | Corrigir apenas P0/P1, estabilizar, recuperar serviço/dados se necessário; sem funcionalidades novas nem refatoração extensa. |
| **30/12** | **Prazo máximo** | Sistema operacional e aceito; publicar checklist final e pendências não bloqueantes separadas no backlog 2027. |

## 4. Regras de execução, classificação e decisões
- **P0 bloqueante:** perda/corrupção de dados, fechamento ou pagamento duplicado, mistura de receita ou estoque entre CNPJs, acesso cross-tenant, indisponibilidade de serviço, falha de backup sem recuperação conhecida. Não liberar produção com P0.
- **P1 essencial:** fluxo diário não completa (comanda, cliente, consulta, OS, agenda, estoque, caixa, relatórios mínimos, acesso). **Zero P1 aberto no aceite**, ou workaround validado e escrito + aprovação expressa do proprietário para pendência de impacto limitado.
- **P2 complementar:** melhorias cosméticas, relatórios avançados, automações, integrações externas; podem ser adiadas sem comprometer 30/12.
- **Regra de 24 horas:** bloqueio sem solução em um dia deve gerar registro de causa, alternativa concreta e decisão de escopo; não entrar em ciclo infinito de auditorias/testes redundantes.
- Cada entrega: **uma PR/commit identificável → teste local/CI apropriado → deploy controlado em serviços afetados → smoke sem dados sensíveis → aceite operacional**. Não publicar componente isolado que dependa de backend ainda não implantado. Conservar branch/sha pinados e rollback. Não duplicar motores existentes.
- Manter um só **quadro de status** na Issue mestre, atualizado no fechamento de cada janela: **Feito | Em validação | Bloqueado | Adiado**; marcar checkbox somente após evidência, não por código escrito.
- **Controle de escopo 06/12:** qualquer funcionalidade ainda não iniciada e que não seja P0/P1 sai da entrega de dezembro. **Congelamento absoluto 14/12:** só correção, homologação e contingência.
- Responsabilidade: **implementação/revisão técnica pela execução de desenvolvimento assistida; validação diária e aceite do proprietário/operadores da Pet King**. Não assumir uma equipe adicional nem inventar assignees. Aprovações necessárias para produção/finanças ficam identificadas por tarefa, e não podem ser inferidas do CI.

## 5. Testes finais mínimos (obrigatórios)
- [ ] Login, permissão de atendente/veterinário/administrador, isolamento entre 2 CNPJs e organização fictícia.
- [ ] Cadastrar cliente e pet, editar/consultar histórico, preservar vínculo.
- [ ] Comanda com produto do CNPJ A + serviço do CNPJ B; remover item, ocultá-lo da UI mas manter auditoria.
- [ ] Fechamento manual misto: registro consistente por empresa, sem venda em dobro, valores e formas de recebimento informados corretamente.
- [ ] Caixa, estoque, lotes/granel e financeiro idênticos aos itens por CNPJ; estorno integral reflete saldos.
- [ ] Consultório: cadastro → atendimento → exame/procedimento → histórico → cobrança.
- [ ] Banho e tosa: agendamento → OS → execução → pacote → comanda → cobrança.
- [ ] Agenda impede conflito de horários e identifica responsável.
- [ ] Financeiro: pagar/receber, crédito/fiado e relatório de fechamento em cada CNPJ.
- [ ] Portal: login do tutor, seus pets e agendamento, sem dados de terceiros.
- [ ] Backup recente acessível, restauração isolada demonstrada, procedimento de recuperação e rollback documentados.
- [ ] Health/API/admin/portal online; zero P0; lista de P1/P2 com aceite explícito.

**Aceite:** no mínimo os 12 cenários acima; evidência de fechamento dos P0/P1, operadores Pet King aprovando execução em operação real, responsável registrando data/versão no GitHub. O sucesso da CI isolada não é substituto.

## 6. Impedimentos que devem ser antecipados
1. **Fechamento unificado:** usar flag e allowlist **somente da organização Pet King e seus dois CNPJs**, depois de aceite de PDV/estoque/estorno; preservar obrigação de documentos fiscais externos.
2. **Código ainda em DRAFT:** integrar PRs com ordem de dependências; garantir que a release ativa do Railway não seja sobrescrita por `main` antigo. A main deve refletir a versão validada até a etapa de RC.
3. **Dados e acesso:** operar testes financeiros com venda de teste identificada, sem exposição de CPF/segredos; restaurar apenas em destino autorizado.
4. **Aprovação do operador:** agendar aceite PDV em 22/11, atendimento/banho em 29/11 e aceite geral em 20/12. Se não houver operador disponível, registrar bloqueio de negócio imediatamente.
5. **Disponibilidade e prazo:** do dia 11/11 ao prazo final são **49 dias corridos**; alvo 23/12 deixa 7 dias de contingência. Qualquer risco de não concluir o MVP precisa ser comunicado como tal, não mascarado com um novo patch.

## 7. Primeiros próximos passos do desenvolvimento
1. Auditar **status real de cada módulo pelo fluxo**, não pela quantidade de arquivos nem por nomes de fases "concluídas". Criar checklist de P0/P1 por frente.
2. Concluir teste operacional do PDV M.5.75 com Pet King; resolver opt-in, permissões e fechamento conjunto manual com dois CNPJs; conferir report/caixa/estoque e estorno.
3. Normalizar base de releases/PRs sem sobrescrever produção: `main`, PRs #35/#36/#38, release pinada, pipelines e deploys.
4. Executar sprints na ordem de dependências; registrar diariamente somente entregas e bloqueios de impacto no prazo.
5. Toda nova conversa sobre PointVet deve consultar **este plano e a Issue mestre** antes de criar novas fases. **Não recomeçar o planejamento ou voltar a M.5.x sem necessidade operacional.**

**Fontes de continuidade:** `ROADMAP_SAAS.md`, `POINTVET_CONTINUIDADE_OFICIAL.md`, Issue #37, PR #36 e PR #38. Este plano prevalece **quanto ao calendário, prioridades e corte de escopo**, sem alterar restrições técnicas de segurança, privacidade e integridade do banco.

## Adendo S3 — Agenda e Pacotes (14/12/2026)
#42 já homologada pelo proprietário (Issue #39 comentário 7720601106, produção 0cbb4d4). Revisão S3 encontrou P1: agenda concorrente para profissional; consumo manual e OS sem lock comum de pacote; recebimento duplicado possível; pacote esgotado sem venda excluído dos pendentes; pet fixo não respeitado no consumo manual; texto antigo dizendo PDV futuro. Correção: locks transacionais por profissional/agenda/pacote/venda; cobrança de esgotado pendente preserva política atual de cadastro antes de pagamento; tutor/pet fixo e origem manual; texto atualizado. Teste HTTP CI com agenda concorrente, consumo simultâneo por OS/manual, pacote esgotado e dupla tentativa de recebimento, cancelamento e relatório. Sem migration, sem integração de pagamento externo, sem redefinir exigência de pré-pagamento. Agenda portal/consultório e fluxos de pacote expirado/reembolso não certificados por este patch; tratar na revisão de portal/financeiro. CI, release isolada, publicação e aceite pendentes.

## S3 — capacidade de agenda solicitada pelo operador
Homologação revelou que agendamento sem profissional permitia sobreposição apesar de conflito por profissional bloqueado. Implementada configuração por CNPJ no módulo BANHO_TOSA: banheiras/mesas, profissionais ativos e habilidades por funcionário, recursos por serviço. Configuração obrigatória antes de novos agendamentos; sem seleção explícita, backend aloca profissional real disponível. Checagem compartilhada com escrita de agenda portal, lock organizacional e contagem de equipamento por intervalo. Mesmo pet não pode sobrepor; registros antigos sem profissional permanecem e reservam capacidade conservadoramente. Sem migration. Banho+tosa reserva ambos equipamentos durante todo o intervalo (não divide etapas), sem presumir quantidades/funcionários reais. Capacidade de execução em tempo real de OS direta, jornadas/turnos/ausências por data, e disponibilidade detalhada do portal ainda não abrangidas. CI e release isolada pendentes; não publicar sem testes. S3 PR55 API já publicada, painel ainda anterior; incorporar frontend PR55 na release cumulativa após CI e gate de saúde.

Cenários adicionados à suíte HTTP: configuração ausente rejeitada; 1 funcionário com agendamento existente rejeita automático; 2 funcionários com uma banheira rejeitam segundo banho; 2 banheiras aceitam segundo banho em outro profissional; função exclusiva de tosa rejeita banho e aceita tosa simultânea quando há recursos. Cancelamento/falta preservados mesmo se profissional não estiver mais ativo. A configuração não altera cadastros ou agendas antigas.

## S3 — cancelamento de agendamento (15/12)
Operador confirmou aprovação dos testes de capacidade da agenda. Identificou ausência de opção de cancelamento no painel. Adicionado botão Cancelar com modal de confirmação, bloqueio durante requisição e autorização agenda.gerenciar. Backend preserva registro/itens/profissional, libera recursos por status CANCELADO, cancela apenas reservas online pendentes, bloqueia pagamento confirmado/processando e OS com check-in, não reabre encerrados. Auditoria explícita. Teste HTTP inclui cancelamento, histórico, reaproveitamento da vaga, tentativa de reabrir/check-in e bloqueios financeiro/OS. Sem migration e sem estorno automático. CI e publicação pendentes; jornadas e OS direta continuam fora desta alteração.

## S3 — Financeiro: redesign visual (15/12)
Após homologação PR57 cancelamento de agenda, proprietário solicitou redesign Financeiro. Nova Visão geral: hierarquia, cores semânticas, ícones, filtros escopo/período antes dos indicadores, cartões de recebíveis/despesas em aberto, fluxo pesquisável com filtros e paginação de todos os movimentos retornados, CNPJs, barras de distribuição de pagamentos e categorias. Abas operacionais mantêm endpoints, permissões e lançamentos por CNPJ; aviso explícito do escopo e tipografia maior. Erros/carregamento não apresentados como saldo zero na Visão geral. Sem novas dependências, sem alteração API, banco ou regras financeiras. Métricas preservam definições atuais; não confundir saldo do período com saldo bancário. Testes unitários de filtros, percentuais e contrato, build e CI antes de deploy apenas admin. Homologação financeira de contas, fiado, conciliação e repasses ainda pendente; não certificar por redesign.


### 15/12/2026 — S3 Pacotes / aceite parcial de fluxos
- Operador informou fechamento conjunto do PDV e relatório de vendas aprovados em 14/12; agendamento pelo portal aprovado. Aceite restrito a esses fluxos; não repetir sem regressão, não inferir aceite geral de isolamento/financeiro/estornos.
- Correção de quantidade de serviços: cadastro e edição de modelos, pacote personalizado e geração a partir de modelo histórico validam créditos inteiros >=1 na API; interface usa min/step inteiros e valida consumo. Produtos mantêm comportamento anterior; sem conversão retroativa, sem migrations e sem mudança da política de cobrança. Novo teste HTTP de regressão com PostgreSQL descartável. CI e publicação ainda pendentes neste commit.
- Próximo: homologar modelo de quatro banhos, recebimento único no PDV do CNPJ, consumo via OS sem cobrança avulsa, saldo, cancelamento de OS e esgotamento; verificar validade e segregação. Definir tratamento de pacote vencido/cancelado com saldo financeiro em aberto e devoluções antes de declarar módulo completo.


### 15/12 — Homologação de pacotes: troca de modelo
- Operador relatou tela em branco ao alterar modelo na modal Novo pacote de cliente após PR59 publicada. Capturas sugerem problema com seletor nativo; console do navegador não disponível, causa exata não confirmada. Substituição por seletor interno à modal, opções ativas, foco, valor e créditos atualizados, tutor/pet e início preservados; captura de valores antes dos updaters React. Nenhuma alteração API, banco ou regras financeiras.
- Regressão em Chromium com PackagesPage real, API simulada e dados descartáveis: trocar A/B/A, manter tutor/pet/data, atualizar valor/créditos e enviar apenas o modelo escolhido ao confirmar. CI e publicação admin pendentes até gates; não declarar aceite operacional antes de reteste pelo operador.

- Atualização da investigação PR60: após ajustar fixture, Chromium reproduziu ReferenceError: modeloId is not defined (CI 49635421273, job 152867621609). Causa confirmada também no código da versão publicada ed34694: selectModelForSale(modelId) referenciava shorthand modeloId inexistente. Corrigido para modeloId: modelId no commit 67b7eef8b181d992fa29aaba9a136190a6159b48. Mantido seletor interno e teste browser; publicar exclusivamente admin após novo CI verde.


### 15/12 — Integração agenda, OS avulsa e pacotes
- Operador confirmou correção de troca de modelo da PR60. Relatou falta de vinculação do pacote no agendamento e na OS avulsa; consumo deve ocorrer automaticamente na conclusão do serviço. Manter contratação na página Pacotes e recebimento na fila existente do PDV, conforme última orientação; não criar segundo fluxo de venda. Invalidação de cache dos créditos após receber.
- Implementação candidata: vínculo explícito ao serviço no agendamento; reserva de saldo (sem débito), transferência ao check-in, baixa única ao marcar FINALIZADO/AGUARDANDO_RETIRADA, proteção de concorrência com consumo manual, liberação ao cancelar/faltar antes de concluir; OS avulsa usa mesma regra. Histórico anterior preservado com creditoPendente=false. Serviços avulsos seguem comanda normal. Política atual de pacote não pago e reembolso preservada; validade revalidada, sem troca automática para cobrança avulsa.
- Migration 20261215210000_grooming_package_reservations estritamente aditiva; CI de upgrade passa a exigir 49 migrations (22+27). Novo teste HTTP em banco descartável. Não aplicar migration em produção sem CI aprovado, verificar backup e gates de publicação. Homologar interface, reserva, conclusão e cancelamento depois da publicação; nenhuma mudança de produção nesta etapa.


### 15/12 — Encadeamento obrigatório de banho e tosa (agenda → OS → comanda)
- Operador homologou todos os cenários PR61. Nova lacuna: agenda não criava OS imediatamente; OS avulsa não criava agenda; OS de pacote sem cobrança não criava comanda. Novo fluxo transacional para registros novos, inclusive portal: cria agenda, OS aguardando check-in e comanda; OS avulsa cria agendamento imediato com capacidade. Check-in reutiliza OS e comanda, lança itens avulsos uma vez; vínculo explícito com outra comanda mantém ACL e só substitui a original se estiver vazia/sem outros vínculos. Até check-in, PDV mostra serviços previstos (não contabilizados como cobrança). Pacotes aparecem na OS da comanda sem lançamento financeiro; comanda exclusivamente operacional encerra na entrega sem venda artificial, se nenhum outro item/vínculo/recebimento pendente. Cancelamento pré-check-in sincroniza agenda/OS/reserva/comanda vazia; recebimentos não são estornados automaticamente.
- Sem nova migration. Registros históricos preservados; lacunas preexistentes devem ser inventariadas e regularizadas de forma controlada, sem gerar cobranças retroativas. CI exige regressões HTTP, capacidade, pacote/estorno, PDV conjunto e portal; publicação ainda pendente, sem dados reais alterados.


### 15/12 — Cancelamento após check-in (correção P1)
- PR62 homologada integralmente pelo operador. Detectada ausência de ação visível para desistência depois do check-in. Reutilizado cancelamento transacional existente da OS: botão na produção, agenda em atendimento e detalhes, confirmação com motivo registrado em auditoria. OS e agenda canceladas, vaga e reservas de pacote liberadas, lançamentos pendentes da OS cancelados; comanda exclusiva fica cancelada sem venda ou movimento de caixa. Comanda compartilhada com outros itens/atendimentos é preservada. Não estornar automaticamente pagamento confirmado/processando, venda faturada ou checkout reservado; manter bloqueio de cancelamento após conclusão do serviço (FINALIZADO/AGUARDANDO_RETIRADA/ENTREGUE). Não alterar regras financeiras já homologadas.
- Regressão HTTP cobre cancelamento concorrente, comanda exclusiva/compartilhada, bloqueio de pagamento confirmado, motivo inválido e pacote sem baixa duplicada. Sem migration. Publicação condicionada a CI integral; registros históricos preservados.


### 15/12 — Refinamento operacional da interface de banho e tosa e pacotes
- PR63 publicada e homologada integralmente pelo operador (Issue #39 comentário 7752245668). Antes do consultório, proprietário pediu revisão das telas de agenda, produção, capacidade, novo agendamento, OS imediata, check-in/detalhe/cancelamento, pacotes de clientes/modelos, novas vendas/modelos, detalhe/consumo e calendário. UX isolada ao admin: cartões por status, controles e tipografia legíveis, navegação por dia/mês com hoje e teclado, modais agrupados e responsivos; capacidade ocultada quando configurada, engrenagem à direita de Novo agendamento + aviso somente em caso de configuração pendente/erro. Nenhuma nova regra de negócio, alteração de backend, migration ou dependência do projeto. Sem manipular dados reais. Preservar regras de permissão, reserva/consumo, comanda compartilhada e cancelamentos.
- Build local dos componentes reais e fixtures via Vite aprovado. Chromium com API simulada: troca de modelo/valor/créditos preservada, calendário/engrenagem/agenda/produção/modais de OS e pacotes em desktop e mobile aprovados (3/3); fluxo de homologação real pelo operador ainda pendente. CI integral e publicação pinada exclusivamente do admin antes da homologação. Após aceite, retomar Consultório + PDV sem expandir escopo adicional. Prazo de 23/12 mantido como meta; risco de atraso permanece e requer priorização dos P0/P1.


### 15/12 — OS detalhada, selects globais e anexos privados
- Operador aprovou redesign da PR64; solicitou OS detalhada com layout novo, padronização de selects em todo o projeto e upload real. Corrigida largura ausente do modal XL; resumo de identificação/etapa/comanda/entrada em largura total, serviços e ficha técnica legíveis, anexos em área própria, responsividade e ações existentes preservadas. Selects nativos do admin e portal recebem o mesmo padrão visual (seta, contraste, foco, disabled e teclado); popup continua nativo do navegador.
- Anexos da OS: JPG/PNG/WEBP/PDF até 10 MB, tipo e legenda, seleção local, armazenamento privado existente, abertura por URL assinada por 300 segundos. API dedicada com permissão de banho/tosa e escopo exato de organização, CNPJ, OS, tutor e pet; valida conteúdo e tamanho, mantém links HTTP(S) legados, sem expor referências privadas como URLs. Arquivos da OS não podem ser abertos/excluídos pelas rotas genéricas de arquivos; desassociação existente marca arquivo excluído, preserva objeto privado para retenção, sem novo botão de exclusão. Upload registrado em auditoria. Sem migration, serviço novo, mudança de credenciais, alteração de pagamentos ou dados reais. 
- Testes locais de assinatura/limite de arquivo e Chromium (desktop/mobile e troca de modelo) 6/6. Regressão HTTP com armazenamento simulado testa upload, vínculo, escopo, links temporários, validação e desassociação no PostgreSQL CI. Build do portal incluído no CI; árvore client-web da base é idêntica à versão publicada, apenas CSS novo. Publicar API antes das interfaces, após CI integral; validar armazenamento real pelo operador com anexo de homologação e registrar aceite antes do consultório.

### 15/12 — Checklist obrigatório de entrada, cadastro rápido e selects customizados
- Operador solicitou dropdown realmente personalizado (não apenas campo/ícone), cadastro rápido de tutor/pet nas modais de agendamento, atendimento imediato e pacote de cliente, e substituição da ficha técnica editável pelo checklist de entrada obrigatório. Componente de seleção compartilhado no admin/portal, com teclado, foco, opções desabilitadas e sem popup nativo nos selects simples; mantém eventos e validação de formulário. Cadastro rápido reutiliza formulários/permissões do PDV, seleciona automaticamente o novo registro e não descarta a modal principal.
- Checklist de nove respostas explícitas sim/não; respostas afirmativas de alergia, lesão, saúde, queda e item deixado exigem descrição; observações livres. Não pré-preencher com respostas antigas. Agendamento futuro não exige checklist; check-in e OS imediata exigem validação no frontend e API, na mesma transação de OS/comanda. Registro individual por OS com data/operador e histórico paginado por pet/CNPJ, inclusive cancelamentos; não alterável pela ficha antiga. Dados anteriores preservados, sem preenchimento retroativo. Migration aditiva 20261216010000_grooming_intake_checklist (50 no total), FK restritiva e modelo separado para evitar exposição em outros includes.
- Executar CI integral, Chromium em desktop/mobile, regressão HTTP e ensaio de migration em banco descartável; verificar backup antes de publicar API e interfaces. Homologação real pelo operador continua necessária; preservar regras financeiras, capacidade, reservas, estornos e cancelamentos. Sem modificação de dados reais durante desenvolvimento.


### 16/12 — S2 Consultório integrado à agenda e PDV
- PR66 homologada integralmente pelo proprietário (Issue #39 comentário 7767363959); API/admin/portal publicados em 677d7ecf, migration 50 concluída. Próxima frente de operação: consultório.
- Corrigida fila e resumo por data agendada (espontâneos pela data de criação), mantendo busca combinada e escopo CNPJ. Agenda portal/admin serializada por empresa (capacidade clínica existente = 1), com janela legada de 30 min quando não há fim. Agendamento portal só reserva; no primeiro início clínico, lança o serviço selecionado na comanda e vincula o pet/CNPJ uma única vez, sem cobrança/recebimento antecipado e sem retroagir atendimentos já iniciados. Preserva procedimentos previamente registrados do mesmo serviço. Prontuário retorna apenas linhas/vendas de seu CNPJ.
- Finalizar salva alterações da ficha e peso em transação, com início/encerramento idempotentes e trava por atendimento; UI preserva alterações não salvas, alerta sobre saída e reutiliza cadastro rápido de tutor/pet. Serviço exige inteiro positivo; valida unidade, precisão e vínculo de lote, e bloqueia escrita em registro cancelado. Cancelamento simples restrito a aguardando sem comanda ou registros — cancelamento de consulta com cobrança ou atendimento iniciado requer conferência e fluxo específico, não estorna automaticamente. Portal só cancela reserva própria ainda aguardando e sem vínculo.
- Testes locais 4/4 de agenda/integridade, parse JSX das telas alteradas e sintaxe Node. CI regressão PostgreSQL com reserva concorrente, fila, isolamento, procedimento inteiro, entrada concorrente, finalização e cancelamento. Sem migration, dependência nova, integração financeira externa, mudança de dados reais ou reabertura de aceites anteriores. Publicação API → admin após CI e verificação de ambiente; portal usa a API, não exige deploy de frontend. Aceite operacional consultório + PDV ainda pendente.


### 16/12 — Refinamento dos cadastros e ficha do tutor antes de prosseguir Consultório
- Operador pediu melhorias nas sete telas: lista, novo/editar cliente, dados pessoais, histórico financeiro, agenda, orçamentos e crédito. Lista e ficha com nova hierarquia, métricas explicitamente limitadas à página quando aplicável, status/ícones, filtros, responsividade; preservadas permissões e ações existentes. O resumo de vendas exclui canceladas/estornadas dos somatórios, mantendo-as no histórico (não altera lançamentos/contas a receber).
- Cadastro administrativo e cadastro rápido reutilizam o mesmo formulário: nome, CPF/CNPJ numérico com validação dos DVs, nascimento para pessoa física, contato e e-mail obrigatórios; telefone adicional opcional (política para não exigir segundo número). Máscaras telefones/CPF/CNPJ/CEP, armazenamento normalizado. Verificação de DV não confirma existência ou situação cadastral; API oficial SERPRO exige integração contratada e CPF+nascimento, não implementada. Cadastro de portal e histórico legado não são alterados retroativamente; edição administrativa exige completar os dados.
- CEP consulta automaticamente ViaCEP via endpoint autenticado e permissionado, somente CEP enviado, timeout e fallback manual; logradouro/bairro/cidade/UF preenchem campos editáveis, número/complemento preservados e respostas antigas não sobrepõem campos manualmente alterados. Endereço opcional. Sem migration, dependência, alteração de documentação fiscal, transações financeiras ou dados reais.
- Testes locais de regras e integração simulada (CEP, máscaras, DVs, datas, cadastro obrigatório e resumo financeiro), regressão PostgreSQL descartável (normalização, duplicidade, legado, isolamento), Chromium em desktop/mobile para cadastro rápido e ficha/tabs. CI integral antes de publicação API → admin, depois homologar endereço real, cadastro inválido e abas. PR67 aceite operacional ainda pendente; retomar Consultório após esta entrega.


### 16/12 — Refinamento da página Pets
- Operador aprovou o resultado visual/cadastral de Clientes (PR68) e solicitou padrão equivalente em Pets, antes de continuar Consultório. Lista com cabeçalho, ícones, métricas (total filtrado e peso somente da página), filtros por texto/espécie, paginação no servidor, ações de peso/edição e suporte responsivo.
- Cadastro e edição na gaveta direita, com seções Tutor, Identificação, Informações complementares e Observações. Retirada apenas da interface administrativa e do payload dos campos alergias/doenças preexistentes: seus valores históricos permanecem intactos; edição depende do registro completo e não troca o tutor. Peso continua sendo registrado no histórico. Cadastro rápido reutiliza modal validada de Clientes e seleciona o novo tutor automaticamente, preservando o rascunho do pet; busca digitável por nome/documento/contato consulta todo o cadastro ativo com paginação, teclado e indicação de ausência de resultados. Respeitar permissões e escopo da organização/CNPJ.
- Sem alteração de API, portal, banco, migration, dependências ou regras financeiras. Regressões do payload e Chromium desktop/mobile com API simulada, além da CI integral; publicar apenas admin em Pet King DEV após aprovação da CI e autorização do operador. Homologar cadastro de pet, pesquisa/cadastro rápido, edição e peso; então retomar Consultório conforme plano e prazo de 30/12.


### 16/12 — Refinamento do catálogo comercial (Produtos e serviços)
- Operador solicitou mesmo padrão visual de Clientes/Pets para lista e todas as modais de criação/edição de produto e serviço. Lista reorganizada com abas, ícones por tipo, cores semânticas, métricas de resultados filtrados, filtros por nome/código, situação e categoria, paginação local sobre a lista já fornecida pelo endpoint, estado vazio/erro e responsividade. Margem média exclui valores não calculáveis e é apresentada como média dos itens filtrados, não indicador de rentabilidade de vendas realizadas.
- Gaveta direita com cabeçalho/rodapé fixos, seções Identificação, Precificação, Produto e estoque / Configurações do serviço, Disponibilidade e Histórico na edição. Preservados campos, cálculos de custo/venda/markup/margem, payloads, unidade e proteção de estoque/lote/histórico de venda, agendamento, vínculo de pet/profissional, comissão e disponibilidade. Margem/markup sem denominador são exibidos como indisponíveis no resumo, sem mudar fórmulas da API. A edição só abre após confirmação do cadastro completo; escopo de cache e rascunho separados por CNPJ/organização. Sem transação financeira, alteração de API, banco, migration, dependência ou dados reais.
- Testes unitários de precificação, payload e métricas, Chromium desktop/mobile com API simulada, CI integral e publicação controlada somente do admin após autorização. Homologar cadastro/edição de produto e serviço, filtros, precificação, controles de estoque/agenda/comissão e histórico. PR69 já publicada, aceite funcional específico ainda pendente; retomar Consultório e preservar prazo de 30/12.
- CI: após duas falhas de infraestrutura HTTP 429 na autenticação Docker Hub, os três serviços PostgreSQL descartáveis dos workflows passaram a buscar as mesmas versões 16 e 18 no registro Docker Official Images em Amazon ECR Public. Sem alteração de versão, migrations, critérios/testes, credenciais ou deploy de banco. Os nove testes Chromium já passaram; executar novamente todas as verificações antes de publicar.

### 17/12 — Ajustes solicitados após publicação do catálogo
- Botão de cadastro consistente no cabeçalho e estado vazio; correção compartilhada de StyledSelect para o botão visual ser o controle associado ao label, evitando disparar o select nativo; ícones distintos para banho/tosa (tesoura, teal), consultório (estetoscópio, roxo), outros serviços (pata).
- SKU definido no servidor quando em branco (PRD-/SRV- + identificador aleatório, unicidade por CNPJ preservada); códigos existentes mantidos. Categoria criada pelo endpoint já existente e selecionada imediatamente. Marca na identificação, reaproveitando os nomes persistidos dos produtos do CNPJ; nova marca entra no rascunho e persiste ao salvar o produto, sem nova tabela/migration.
- Lotes com saldo e validade consultados no módulo Estoque do CNPJ autorizado. Atalho voluntário “Salvar e registrar entrada” abre a entrada normal com o produto selecionado; somente a confirmação da entrada movimenta saldo/custo e grava lote. Validade exige lote; datas conflitantes para o mesmo lote são recusadas. Nenhum estoque inicial presumido.
- Testes de unidade, navegador desktop/mobile e integração em PostgreSQL descartável; publicação deve aguardar CI completo e autorização específica para API e admin. Validar posteriormente a operação real, sem tocar no portal, Postgres ou workers.

### 17/12 — Refinamento visual do módulo Estoque
- Continuidade do padrão Clientes/Pets/Catálogo em Estoque: cabeçalho e ações, indicadores semânticos com dados reais do CNPJ, cinco abas, tabelas e estados vazios/carregamento/erro, filtros de produto/SKU/código e situação, consulta de lotes com saldo e validade.
- Modais de fornecedor, ajuste, entrada, inventário (criação e contagem) e confirmação de cancelamento com layout responsivo, selects compartilhados, campos e totais legíveis. A busca da tabela não restringe produtos disponíveis nas entradas/ajustes; mantém regras de controle de estoque e validações, endpoints, payloads, isolamento e permissões. Cancelamento continua no endpoint e auditoria existentes, com confirmação explícita. Não altera regras de saldo, custo médio, lotes, inventário, PDV ou finanças.
- Sem alteração de API, schema/migration, portal, dependências ou dados de produção. Regressão Chromium desktop/mobile com API simulada cobrindo filtros, seleção por label, lotes, cadastro/edição de fornecedor, entrada e validação de lote, ajuste, inventário e cancelamento. Publicar somente admin após CI e autorização do operador; aceite funcional em Pet King pendente.

### 17/12 — Refinamento visual de Funcionários
- Continuidade do padrão Clientes/Pets/Catálogo/Estoque: cabeçalho, métricas semânticas (resultados atuais e funções ativas), pesquisa existente por nome/CPF/matrícula, filtros de situação e empresa, paginação local, chips de empresas e vínculo principal, estados vazios/erro, botões e ícones acessíveis.
- Gavetas de cadastro/edição e funções, seções Identificação, Contato, Vínculo trabalhista, Empresas e Observações. Campos e rodapés padronizados; preservados dados cadastrais, salário, vínculo de usuário separado, função inativa já associada e seleção de CNPJ principal. Permissões e cache por organização/CNPJ mantidos.
- Jornada semanal responsiva por CNPJ: dias ativos/folgas, horários e tolerância legíveis. Salva apenas a empresa selecionada; impede troca inadvertida enquanto há edição não salva (reverter ou salvar). Intervalos nulos existentes permanecem nulos; datas cadastrais de calendário exibidas sem deslocamento de fuso. Sem alteração da API, schema, ponto, cálculo de jornada, folha, portal, dependências ou dados reais.
- Regressões Chromium desktop/mobile com API simulada: pesquisa/filtros, funções, cadastro/edição de funcionário e empresas, jornada por CNPJ e permissão somente leitura. CI integral antes de publicação controlada exclusivamente no admin após autorização; homologação pelo operador pendente.

### 17/12/2026 — Padronização de operações e RH
- Matrícula automática no cadastro sem código (MAT- + identificador aleatório; unicidade na organização), preservando matrículas manuais e preenchendo legados sem matrícula ao editar. Sem alteração de schema ou backfill em massa.
- Pacotes e Banho e Tosa alinhados aos cabeçalhos, cartões, tipografia e botões do catálogo/estoque/RH.
- Ponto eletrônico: batidas, fechamento e ajustes com componentes acessíveis e responsivos, modais com rodapé fixo; regras e endpoints preservados.
- Gate: testes unitários, PostgreSQL descartável, navegadores desktop/mobile, compilação e CI; publicação controlada API + admin, mantendo portal e banco intocados.

### 17/12/2026 — Consultório, etapa 1 (candidata)
- Ficha clínica em rota própria, parâmetros no topo, editor estruturado com autosave de diferenças e controle otimista de revisão, histórico paginado separado da ficha e anexos privados por atendimento/CNPJ.
- Migração aditiva `20261217223000_clinical_record_editor`: coluna JSONB opcional; campos anteriores, estoque e comandas preservados. Sem preenchimento retroativo nem exclusão de dados.
- Prontuário finalizado somente leitura; anexos com links temporários e remoção lógica durante atendimento. Upload PDF/JPG/PNG/WEBP, até 10 MB por arquivo. Sem persistência de conteúdo clínico no navegador.
- Próximas etapas: receituário/documentos, vacinas e vermífugos vinculados ao catálogo e estoque, exames/procedimentos por categoria, retorno e agenda/portal, adendos auditáveis.
- Publicação controlada: após CI e autorização explícita da migração, API primeiro, painel depois; portal não precisa ser republicado.
