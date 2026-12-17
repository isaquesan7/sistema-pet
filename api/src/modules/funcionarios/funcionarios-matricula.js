import { randomBytes } from "node:crypto";

export function gerarMatriculaFuncionario() {
  return `MAT-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export function conflitoMatricula(error) {
  return error?.code === "P2002" && /matricula/i.test(JSON.stringify(error.meta || {}));
}

// The database enforces uniqueness within the organization, including concurrent
// manual and automatic registrations. Retry only collisions of generated codes.
export async function comMatriculaFuncionario(informada, atual, salvar, gerar = gerarMatriculaFuncionario) {
  const manual = informada?.trim();
  if (manual || atual?.trim()) {
    try { return await salvar(manual || undefined); }
    catch (error) {
      if (conflitoMatricula(error)) throw new Error("MATRICULA_JA_CADASTRADA");
      throw error;
    }
  }
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    try { return await salvar(gerar()); }
    catch (error) {
      if (!conflitoMatricula(error)) throw error;
    }
  }
  throw new Error("MATRICULA_INDISPONIVEL");
}
