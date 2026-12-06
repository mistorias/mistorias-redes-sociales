// Lectura del entorno compartida por los puntos de entrada. Cada uno recibe
// el entorno como parámetro de su `main`, en vez de leer `process.env` por
// dentro.

export type Env = Readonly<Record<string, string | undefined>>;

export const required = (env: Env, name: string): string => {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
};

export const DEFAULT_BUFFER_API_URL = "https://api.buffer.com";
