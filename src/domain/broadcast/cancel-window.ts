// La ventana de cancelación: el tiempo entre crear los borradores y agendarlos
// (ADR 0003, paso 4). Se valida antes de tocar Buffer.

export const DEFAULT_CANCEL_WINDOW_SECONDS = 60;
const MIN_SECONDS = 10;
const MAX_SECONDS = 3600;

export class CancelWindowError extends Error {}

// `raw` es la variable de repositorio `BROADCAST_CANCEL_WINDOW_SECONDS`:
// ausente o vacía vale el valor por defecto.
export const parseCancelWindowSeconds = (raw: string | undefined): number => {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_CANCEL_WINDOW_SECONDS;
  }
  // Solo dígitos: `Number` también aceptaría "1e2" o "0x20".
  const seconds = /^\d+$/.test(raw.trim()) ? Number(raw) : Number.NaN;
  if (!(seconds >= MIN_SECONDS && seconds <= MAX_SECONDS)) {
    throw new CancelWindowError(
      `BROADCAST_CANCEL_WINDOW_SECONDS must be an integer between ${MIN_SECONDS} and ${MAX_SECONDS}, got "${raw}"`,
    );
  }
  return seconds;
};
