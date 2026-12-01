// Una historia publicada de Mistorias, con lo que hace falta para proponer su
// difusión (ADR 0003). El feed del sitio la entrega; el dominio no sabe de
// dónde viene.

export type Story = {
  readonly id: string;
  readonly url: string;
  readonly summary: string;
  readonly datePublished: string;
  readonly image: string | undefined;
  readonly imageAlt: string | undefined;
  readonly leadNewsTitle: string | undefined;
  readonly themes: readonly string[];
};
