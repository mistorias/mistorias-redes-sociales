// Los dos fallos propios de la integración con Buffer.

// Buffer respondió algo que el código no puede usar: un estado HTTP de error,
// un cuerpo que no es JSON, `errors` de GraphQL, una forma inesperada o el
// rechazo de una mutación.
export class BufferError extends Error {}

// El cliente se negó a enviar una operación (ADR 0004): no está en la lista
// blanca, pide un modo que publicaría ya o es una mutación en un cliente de
// solo lectura.
export class UnsafeOperationError extends Error {}
