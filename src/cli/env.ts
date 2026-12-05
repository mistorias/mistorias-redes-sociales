// Lectura del entorno compartida por los puntos de entrada.

export const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
};

export const DEFAULT_BUFFER_API_URL = "https://api.buffer.com";
