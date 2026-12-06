// Mutation testing: mide si los tests detectan un cambio real en el código, no
// solo si lo ejecutan, que es lo único que ve la cobertura. Sigue el patrón de
// mistorias-web (su ADR 0019); ver docs/adr/0006-mutation-testing.md.
const config = {
  // pnpm no deja node_modules plano, así que Stryker no encuentra el runner
  // por su cuenta: hay que declararlo.
  plugins: ["@stryker-mutator/vitest-runner"],
  testRunner: "vitest",
  // Stryker reescribe el tsconfig en su copia del repo con la API de
  // JavaScript de TypeScript, que TypeScript 7 ya no trae. La copia no lo
  // necesita: vitest no lo lee y no tiene `extends` ni referencias.
  ignorePatterns: ["tsconfig.json"],
  // Los tests viven junto al código, así que no se mutan. Tampoco los puntos
  // de entrada de src/cli/, que la cobertura ya deja fuera: solo leen el
  // entorno y llaman a un job, que es lo que se prueba.
  mutate: ["src/**/*.ts", "!src/**/*.test.ts", "!src/cli/**"],
  // Las constantes y los esquemas de zod se evalúan al importar el módulo: sin
  // esto, Stryker corre la suite completa por cada uno de esos mutantes.
  ignoreStatic: true,
  // El mismo umbral de mistorias-web: un puntaje menor hace fallar
  // `pnpm mutation-test`.
  thresholds: { break: 75 },
  // `index.html` deja el reporte en una URL de carpeta en GitHub Pages.
  htmlReporter: { fileName: "reports/mutation/index.html" },
};

export default config;
