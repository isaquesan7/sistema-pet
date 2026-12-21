import { partitionMessages } from "../fiscal-partition.js";
const messages={
  100:"NFC-e autorizada.",101:"NFC-e cancelada.",135:"Evento registrado e vinculado.",217:"NFC-e ainda não localizada. Conferir novamente antes de emitir.",
  204:"Nota com esta chave já existe. Consulte o protocolo antes de tentar novamente.",539:"Numeração já utilizada com outra chave. Conferência fiscal necessária.",
  108:"SEFAZ temporariamente indisponível.",109:"SEFAZ sem previsão de retorno.",656:"SEFAZ limitou consultas. Aguarde antes de repetir.",
  215:"XML fora do leiaute fiscal. Revise a configuração.",225:"XML do lote não atende ao leiaute.",242:"Mensagem SOAP inválida.",213:"Certificado não corresponde ao emitente.",
  280:"Certificado inválido.",281:"Certificado vencido.",301:"Irregularidade fiscal do emitente.",302:"Irregularidade fiscal do destinatário.",303:"Destinatário não habilitado.",
  337:"CFOP incompatível com MEI.",382:"CFOP incompatível com CSOSN.",386:"CFOP incompatível com CSOSN.",462:"Código de segurança CSC não cadastrado.",463:"CSC revogado.",464:"CSC não corresponde à UF.",
  590:"Regime tributário incompatível com tributação.",600:"CSOSN incompatível com NFC-e.",778:"NCM inválido ou inexistente.",782:"CSOSN inválido para MEI.",865:"Valores de pagamentos menores que o total da nota.",
  1275:"Informe o grupo de totais do IBS/CBS do Simples Nacional.",1276:"Grupo de totais IBS/CBS do Simples Nacional informado indevidamente.",1277:"Total do IBS no Simples Nacional diverge da soma dos itens.",1284:"Total da CBS no Simples Nacional diverge da soma dos itens.",
  501:"Prazo de cancelamento ultrapassado.",573:"Evento duplicado. Consulte o protocolo."
};
export function mapSefaz(code){
  const c=Number(code);
  const knownRtc=[1275,1276,1277,1284].includes(c);
  const uncertain=[0,103,104,105,106,108,109,128,136,204,217,539,573,656].includes(c)||!Number.isInteger(c)||c<100||(c>999&&!knownRtc);
  return {cStat:Number.isInteger(c)&&c>=100&&c<=9999?c:null,uncertain,message:messages[c]||"Retorno fiscal requer conferência. Consulte o código SEFAZ."};
}
export function friendlyLocal(code){
  const errors={
    NFCE_CONTINGENCIA_DESABILITADA:"A contingência ainda não está habilitada para esta homologação.",
    NFCE_CONTINGENCIA_MOTIVO_INVALIDO:"Informe o motivo técnico da contingência (15 a 255 caracteres).",
    NFCE_CONTINGENCIA_IDENTIDADE_RESERVADA:"Esta nota já tem um número, modo ou identidade fiscal. Consulte a SEFAZ; não gere outra nota para a mesma venda.",
    NFCE_STATUS_INVALIDO:"Não foi possível validar a resposta do ambiente de homologação da SEFAZ-BA.",
    NFCE_PREF_INVALIDA:"Escolha emissão sob demanda ou automática, sem combinar as duas opções.",
    NFCE_STORAGE_INDISPONIVEL:"O armazenamento fiscal privado ainda não está disponível.",
    NFCE_SERIE_ESGOTADA:"A numeração desta série está esgotada.",
    NFCE_DESABILITE_ANTES_DE_CONFIGURAR:"Desative a NFC-e nativa antes de alterar a configuração fiscal.",
    NFCE_VENDA_INCOMPATIVEL:"A venda ou o regime não é compatível com o piloto fiscal.",
    NFCE_DESABILITADA:"Integração NFC-e não habilitada em homologação.",
    NFCE_EMITENTE_INCOMPLETO:"Complete o CNPJ, inscrição estadual, endereço e código IBGE do emitente.",
    NFCE_CONFIG_MUDOU:"A configuração da NFC-e mudou durante a operação. Atualize a tela e tente novamente.",
    NFCE_LEGADO_REQUER_REVISAO:"Rascunho de NFC-e anterior ao motor nativo. Revise e cancele o rascunho antes de emitir pela fila nativa.",
    NFCE_VENDA_MISTA_OU_INSUMO:"Esta versão só emite vendas de mercadorias de revenda; separe os serviços e insumos.",
    NFCE_TRIBUTACAO_NAO_SUPORTADA:"Revise NCM e origem. Piloto: 102/5102 para MEI e Simples; 500/5405 apenas para Simples.",
    NFCE_PAGAMENTO_NAO_SUPORTADO:"Confira os pagamentos aprovados e o caixa desta venda.",
    NFCE_CAIXA_INDEFINIDO:"Não foi possível identificar um único caixa para a venda.",
    NFCE_ACRESCIMO_NAO_SUPORTADO:"Acréscimos ainda requerem um fluxo fiscal validado.",
    NFCE_VALORES_INVALIDOS:"Os valores dos itens, descontos e pagamentos não conferem.",
    NFCE_DESTINATARIO_NAO_SUPORTADO:"Informe um CPF válido de consumidor final. CNPJ e outros destinatários ainda não fazem parte do piloto.",
    NFCE_DESTINATARIO_OBRIGATORIO_BA:"Na Bahia, identifique o consumidor nas vendas a partir de R$ 500,00. O piloto aceita CPF válido.",
    NFCE_CREDENCIAL_AUSENTE_OU_VENCIDA:"Cadastre um certificado A1 válido e CSC de homologação.",
    NFCE_SERIE_NAO_CONFIGURADA:"Configure a série NFC-e do caixa neste ambiente.",
    NFCE_CERTIFICADO_INVALIDO:"Certificado inválido ou senha incorreta.",
    NFCE_CERTIFICADO_CNPJ_DIVERGENTE:"O CNPJ do certificado não corresponde ao emitente.",
    NFCE_CERTIFICADO_VENCIDO:"O certificado A1 está vencido ou ainda não é válido.",
    NFCE_CHAVE_INDISPONIVEL:"A chave de proteção fiscal não está disponível.",
    NFCE_CSC_INVALIDO:"Identificador ou token CSC inválido.",
    NFCE_XML_INVALIDO:"O XML fiscal não passou nas verificações locais.",
    NFCE_ST_CONFIG_INVALIDA:"Para 500/5405, informe CEST e os valores de ICMS-ST/FCP por unidade, conferidos com a contabilidade.",
    NFCE_EMPRESA_NAO_ENCONTRADA:"Empresa não encontrada nesta organização.",
    NFCE_RTC_CONFIG_INVALIDA:"Configure o perfil IBS/CBS do Simples Nacional, competência e alíquotas efetivas validadas pela contabilidade.",
    NFCE_RTC_ITEM_INVALIDO:"Confirme a classificação IBS/CBS de cada produto na tributação do catálogo. Alterações dos códigos fiscais exigem nova conferência.",
    NFCE_RTC_COMPETENCIA_INVALIDA:"A venda, o XML e a configuração de IBS/CBS devem pertencer à mesma competência. Confira com a contabilidade.",
    NFCE_RTC_REGULAR_PENDENTE:"O regime regular de IBS/CBS ainda não está habilitado no piloto.",
    NFCE_RTC_HOMOLOGACAO_BLOQUEADA:"A transmissão do perfil IBS/CBS de 2027 ainda está bloqueada para homologação controlada.",
    NFCE_RTC_PENDENTE:"A versão fiscal de 2027 para o Simples ainda precisa da configuração e validação de IBS/CBS. Nenhuma nota nova foi enviada.",
    NFCE_GTIN_INVALIDO:"Código de barras incompatível com GTIN.",
    NFCE_CONSULTA_NECESSARIA:"Resultado da transmissão ainda incerto. Consulte a SEFAZ antes de qualquer reenvio."
  };
  return partitionMessages[code]||errors[code]||"Não foi possível concluir a operação fiscal. Confira a configuração e o retorno.";
}
