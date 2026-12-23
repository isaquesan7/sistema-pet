# Consultório — receituário simples estruturado e personalizado
Base: release fiscal em homologação; emissão NFC-e e portal permanecem sem alteração.

## Escopo
- Editor: seleção de quantidade/unidade, via de administração, concentração, dose, frequência e duração, com opções personalizadas. Quantidades/medidas positivas e decimais em pt-BR; frequência por período inteira. Nenhuma sugestão clínica automática.
- Os valores são compostos em textos compatíveis com os mesmos campos da API; não há migração. O fluxo de revisão, confirmação, idempotência e impressão de duas vias permanece.
- Novas receitas recebem no snapshot a marca da organização apurada no servidor; a alteração da marca invalida a prévia (mas não uma reemissão idempotente). Prévia e impressão usam o mesmo layout, logo no cabeçalho e marca d'água suave. Cor escurecida quando necessária para contraste. Receitas anteriores e documentos clínicos preservam o layout histórico.
- A URL da logo é preservada, não o arquivo: uma logo removida/substituída ou URL externa indisponível pode deixar de carregar em uma reimpressão histórica. Não ampliar acesso público a objetos antigos nem alterar os registros.
- Local: testes unitários de prescrição/markup e build da fixture aprovados. Teste Chromium local bloqueado por executável ausente; executar CI completo para navegador, API/isolamento e regressões. Publicação API e admin somente após CI verde e autorização explícita; sem migração ou portal.
