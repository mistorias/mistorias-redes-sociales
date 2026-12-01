// Cómo reacciona el cliente al 429 del plan gratuito (150 requests cada 15
// minutos, ver el issue #13). Una ventana de 15 minutos no se espera dentro de
// un job: el tope de espera es corto y, pasado, el job falla.

export type RateLimitPolicy = {
  readonly maxRetries: number;
  readonly maxWaitSeconds: number;
  // Se inyecta para que los tests no esperen de verdad (ADR 0005).
  readonly sleep: (milliseconds: number) => Promise<void>;
};

export const DEFAULT_RATE_LIMIT: RateLimitPolicy = {
  maxRetries: 2,
  maxWaitSeconds: 60,
  sleep: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

// `retry-after` puede traer segundos o una fecha HTTP. Buffer manda segundos;
// cualquier otra cosa se trata como "no dijo cuánto esperar".
export const parseRetryAfter = (header: string | null): number | null =>
  header !== null && /^\d+$/.test(header) ? Number(header) : null;
