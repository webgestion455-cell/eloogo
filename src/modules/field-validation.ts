import type { Field } from "@/modules/kinds";

/** Shared client-side validation for generic sector records. Database rules remain authoritative. */
export function validateFieldValue(field: Pick<Field, "type" | "label" | "min" | "max" | "step">, value: string): string | null {
  if (!value.trim()) return null;

  if (field.type === "number" || field.type === "money") {
    const number = Number(value);
    if (!Number.isFinite(number)) return `« ${field.label} » doit être un nombre valide.`;
    if (field.min !== undefined && number < field.min) {
      return `« ${field.label} » doit être supérieur ou égal à ${field.min}.`;
    }
    if (field.max !== undefined && number > field.max) {
      return `« ${field.label} » doit être inférieur ou égal à ${field.max}.`;
    }
    if (field.step && field.step > 0) {
      const base = field.min ?? 0;
      const units = (number - base) / field.step;
      if (Math.abs(units - Math.round(units)) > 1e-7) {
        return `« ${field.label} » doit respecter un pas de ${field.step}.`;
      }
    }
  }

  if (field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return `« ${field.label} » doit être une adresse e-mail valide.`;
  }

  return null;
}
