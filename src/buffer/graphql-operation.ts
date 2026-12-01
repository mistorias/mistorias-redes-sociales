// La forma de una operación GraphQL lista para enviar a Buffer. Los
// constructores de `operations.ts` la producen; el transporte de `client.ts`
// la envía.

export type Operation = {
  readonly kind: "query" | "mutation";
  readonly name: string;
  readonly query: string;
  readonly variables: Readonly<Record<string, unknown>>;
};
