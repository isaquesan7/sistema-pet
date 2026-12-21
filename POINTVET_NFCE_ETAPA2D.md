# PointVet — NFC-e nativa — Etapa 2D: RTC 2027 (Simples dentro do DAS)

Continuação da PR #96. Escopo deliberadamente limitado ao varejo interno na Bahia, homologação, CRT=1, IBS/CBS dentro do DAS (não regime regular), atividade 01, CST 000 e cClassTrib 000001 com confirmação contábil por produto. Não classificar automaticamente por NCM. CRT=4 permanece no leiaute anterior sem grupo IBS/CBS. CRT=1 anterior a 2027 permanece inalterado.

Referências de implementação: Portal Nacional NF-e, NT 2026.005 v1.01 (Simples Nacional, 02/12/2026), NT 2025.002 v1.61 (RTC, 09/12/2026), tabela oficial cClassTrib, esquemas XML incluídos no NFeWizard. Percentuais efetivos dependem da empresa e da competência, e precisam de confirmação da contabilidade; dados de teste são sintéticos, não recomendações fiscais.

## Banco e operação
Migração aditiva 20261221010000_nfce_rtc_sn: duas colunas JSONB opcionais, sem backfill ou alteração dos registros anteriores. Perfil mensal por CNPJ com modo DAS/REGULAR, competência 2027-MM, referência contábil e alíquotas efetivas positivas com até quatro casas decimais no modo DAS. REGULAR é preferência registrada, ainda não suportada para emissão. Perfil de item contém classificação explícita vinculada aos códigos NCM/CFOP/CSOSN/CEST/origem; mudanças desses dados exigem reconfirmação. Cadastro e alterações auditados; alteração de perfil de empresa exige piloto desabilitado. Permissões fiscais preexistentes e escopo por organização/CNPJ.

Configuração no painel Fiscal → Configuração → IBS e CBS; Tributação → editar produto → IBS/CBS. Operador não deve trocar o regime ou habilitar uma empresa sem validação contábil.

## Motor e gates
- Para CRT=1 a partir de 01/01/2027 no horário fiscal local, exige perfil da mesma competência da venda e emissão, e classificação confirmada de TODOS os itens.
- Base restrita à receita líquida de mercadoria no fluxo atual (descontos de item e desconto global rateado; acréscimos não suportados). Cálculo por linha em centavos com BigInt e alíquotas de quatro casas decimais; totais somados exatamente. Não acrescentar tributos dentro do DAS ao total cobrado. Snapshot de item preserva classificação, origem da orientação, competência, alíquotas e valores.
- XML: prod.cAtivSN; imposto.IBSCBS com CST/cClassTrib e gTribSN.gIBSSN/gCBSSN; total.IBSCBSTot.gTribSN, vBCIBSCBS zero (sem grupo de base regular), vItem e vNFTot líquidos. Sem tpRegimeIBSCBS e gIBSCBS regular. Canônico para o perfil restrito, sujeito à homologação SEFAZ.
- Além dos gates do piloto BA já existentes, a autorização de RTC requer a variável POINTVET_NFCE_RTC_HOMOLOGACAO_ENABLED=1, que deve permanecer ausente nesta etapa. Bloqueia antes da numeração, assinatura e envio; valida competência do XML já preparado. XML previamente assinado segue consulta sem retransmissão; consultas/cancelamentos de documentos anteriores preservados.
- Códigos de rejeição RTC de quatro dígitos preservados; desconhecidos tratados de forma conservadora.
- Nenhuma alteração no checkout, pagamentos, estoque, portal, emissão de serviços, documentos já emitidos ou sequência fiscal.

## Validação e próximos passos
Prisma validate/generate, testes de contrato com valores sintéticos e certificado A1 sintético (XML assinado, validação XSD offline, sem conexão SEFAZ); testes de isolamento e persistência em CI PostgreSQL, migração escalonada e fixture do painel. CI e publicação são etapas distintas. Sem transmissão SEFAZ, sem publicação de produção e sem liberar a flag RTC nesta etapa. Pendentes: homologação real, perfil regular de IBS/CBS, outras classificações/regimes, partição mercadorias/serviços, contingência e validação fiscal/contábil específica. Não prometer conformidade integral.
