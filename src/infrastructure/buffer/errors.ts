// Los dos fallos propios de la integración con Buffer.

// Buffer respondió algo que el código no puede usar: un estado HTTP de error,
// un cuerpo que no es JSON, `errors` de GraphQL, una forma inesperada o el
// rechazo de una mutación.
export class BufferError extends Error {}

// El cliente se negó a enviar una operación (ADR 0004): no está en la lista
// blanca, pide un modo que publicaría ya o es una mutación en un cliente de
// solo lectura.
export class UnsafeOperationError extends Error {}

// Buffer respondió 429 y el cliente ya no va a esperar más: o `retry-after`
// supera el tope, o se agotaron los reintentos, o Buffer no dijo cuánto
// esperar (`null`). Quien la recibe decide: el job falla y queda a la vista.
export class RateLimitedError extends BufferError {
  readonly retryAfterSeconds: number | null;

  constructor(operationName: string, retryAfterSeconds: number | null) {
    super(
      retryAfterSeconds === null
        ? `Buffer rate-limited ${operationName}: it did not say when to retry`
        : `Buffer rate-limited ${operationName}: retry after ${retryAfterSeconds} seconds`,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
