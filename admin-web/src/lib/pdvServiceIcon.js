// Presentation only: prefer the catalog's actual company type over names.
// No classification here changes ownership, price or service requirements.
export function pdvItemIconKind(item, fallbackCompany){
 if((item.itemCatalogo?.tipo||item.tipo)!=="SERVICO")return "PRODUCT";
 const company=item.empresa||fallbackCompany;
 if(company?.tipo==="BANHO_TOSA")return "GROOMING";
 if(company?.tipo==="LOJA_CONSULTORIO")return "CLINICAL";
 // Legacy records may not include company type; distinguish explicit services.
 const label=[item.descricao,item.nome,company?.nomeFantasia].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(/\b(banho|tosa|tosagem)\b/.test(label))return "GROOMING";
 if(/\b(consulta|consultorio|vacina|vacinacao|exame|procedimento clinico)\b/.test(label))return "CLINICAL";
 return "SERVICE";
}
