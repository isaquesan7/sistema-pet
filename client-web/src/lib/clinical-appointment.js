export function clinicalAppointment(x){
 return {id:x.id,tipo:"CONSULTORIO",title:x.retorno?"Retorno veterinário":x.itemAgendado?.nome||"Consulta veterinária",date:x.agendadoPara,pet:x.pet?.nome,status:x.status,vet:x.veterinario?.nome,retorno:Boolean(x.retorno),canCancel:x.origem==="APP"&&!x.retorno};
}
