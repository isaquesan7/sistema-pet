import {digits,registrationErrors} from "./clientRegistrationRules.js";
export const emptyClientForm = {
  nome: "",
  cpfCnpj: "",
  telefone: "",
  whatsapp: "",
  email: "",
  dataNascimento: "",
  cep: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  estado: "",
  observacoes: "",
};
export const emptyPetForm = {
  clienteId: "",
  especieId: "",
  racaId: "",
  nome: "",
  sexo: "NAO_INFORMADO",
  dataNascimento: "",
  castrado: "",
  cor: "",
  microchip: "",
  fotoUrl: "",
  alergias: "",
  doencasPreexistentes: "",
  observacoes: "",
  peso: "",
};
export function clientRegistrationPayload(form){return {
      ...form,
      nome: form.nome.trim(),
      cpfCnpj: digits(form.cpfCnpj) || null,
      telefone: digits(form.telefone) || null,
      whatsapp: digits(form.whatsapp) || null,
      email: form.email.trim().toLowerCase() || null,
      dataNascimento: form.dataNascimento || null,
      cep: digits(form.cep) || null,
      logradouro: form.logradouro || null,
      numero: form.numero || null,
      complemento: form.complemento || null,
      bairro: form.bairro || null,
      cidade: form.cidade || null,
      estado: form.estado || null,
      observacoes: form.observacoes || null,
    };
}
export function petRegistrationPayload(form,editingPet=false){
const payload = {
      ...(editingPet ? {} : { clienteId: form.clienteId }),
      especieId: form.especieId,
      racaId: form.racaId || null,
      nome: form.nome.trim(),
      sexo: form.sexo,
      dataNascimento: form.dataNascimento || null,
      castrado: form.castrado === "" ? null : form.castrado === "true",
      cor: form.cor || null,
      microchip: form.microchip || null,
      fotoUrl: form.fotoUrl || null,
      // Clinical alerts are managed in clinical workflows, not registration.
      // Omit them to preserve historical values on PATCH.
      observacoes: form.observacoes || null,
      ...(form.peso ? { peso: Number(form.peso) } : {}),
    };

    return payload;
}


export function clientFormFromRecord(client){return Object.fromEntries(Object.keys(emptyClientForm).map(k=>[k,k==="dataNascimento"?String(client?.[k]||"").slice(0,10):client?.[k]||""]));}
export function validateClientForm(form){return Object.values(registrationErrors(form)).join(" ");}

