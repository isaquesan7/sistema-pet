import { z } from "zod";

export const TIMEZONE_OPTIONS = [
  ["America/Sao_Paulo", "Horário de Brasília (São Paulo)"],
  ["America/Bahia", "Salvador (Bahia)"],
];
export const CURRENCY_OPTIONS = [["BRL", "Real brasileiro (BRL)"]];
export const PREFERENCE_KEYS = ["whatsapp", "telefone", "email", "timezone", "moeda"];

export function phoneInputDigits(value) {
  const text = String(value ?? "").trim();
  const digits = text.replace(/\D/g, "");
  return text.startsWith("+55")
    ? digits.slice(2) : digits;
}
const validPhone = value => /^[1-9][1-9](?:[2-5]\d{7}|9\d{8})$/.test(value);
function storedPhone(value) {
  const raw = String(value ?? "");
  const digits = phoneInputDigits(raw);
  return /^(?:\+55)?[0-9()\s-]+$/.test(raw.trim()) && validPhone(digits) ? digits : raw;
}
export function phoneMask(value) {
  // Never truncate an invalid or overlong number into a different valid number.
  if (!/^\d{1,11}$/.test(value)) return value;
  if (value.length <= 2) return "(" + value;
  const local = value.slice(2), split = local.startsWith("9") || local.length === 9 ? 5 : 4;
  return "(" + value.slice(0, 2) + ") " + local.slice(0, split)
    + (local.length > split ? "-" + local.slice(split) : "");
}
export function initialPreferences(config = {}) {
  return {
    whatsapp: storedPhone(config.whatsapp), telefone: storedPhone(config.telefone),
    email: config.email ?? "", timezone: config.timezone || "America/Sao_Paulo",
    moeda: config.moeda || "BRL",
  };
}
export function preferenceFieldError(key, value) {
  if (key === "whatsapp" || key === "telefone")
    return value === "" || validPhone(value) ? "" : "Informe um número válido com DDD (10 ou 11 dígitos).";
  if (key === "email")
    return !value.trim() || z.string().email().safeParse(value.trim()).success ? "" : "Informe um e-mail válido, como nome@exemplo.com.";
  const options = key === "timezone" ? TIMEZONE_OPTIONS : CURRENCY_OPTIONS;
  return options.some(([id]) => id === value) ? "" : "Selecione uma opção compatível.";
}
export function preparePreferences(form, baseline) {
  const patch = {}, errors = {};
  for (const key of PREFERENCE_KEYS) {
    if (form[key] === baseline[key]) continue;
    const error = preferenceFieldError(key, form[key]);
    if (error) errors[key] = error;
    else patch[key] = form[key].trim();
  }
  return { patch, errors };
}
