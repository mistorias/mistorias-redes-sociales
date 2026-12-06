# ADR 0006: Mutation testing con Stryker y reporte nocturno en GitHub Pages

## Estado

Aceptada. Resuelve el pendiente del
[ADR 0005](0005-tests-de-integracion-con-servidor-falso.md).

## Contexto

La cobertura (`pnpm test:coverage`) dice qué líneas ejecutó un test, no si el
test notaría que una de ellas cambia. El mutation testing responde eso: corre
variantes apenas rotas del código («mutantes») y cuenta cuántas hacen fallar un
test.

mistorias-web ya lo resolvió en su
[ADR 0019](https://github.com/mistorias/mistorias-web/blob/main/docs/adr/0019-mutation-testing-y-su-reporte-en-github-pages.md).
Este repo sigue el mismo patrón, con las diferencias de abajo.

## Decisión

Lo mismo que mistorias-web:

- **Stryker** (`@stryker-mutator/core` con `@stryker-mutator/vitest-runner`),
  configurado en `stryker.config.mjs` y corrido con `pnpm mutation-test`. El
  runner se declara en `plugins`, porque pnpm no deja `node_modules` plano.
- **Umbral de 75 %** (`thresholds.break`), en el PR y en la corrida nocturna.
- **En la CI, solo lo que cambió:** el paso calcula con `git diff` los `.ts` de
  `src/` que cambiaron contra la base del PR, o contra el commit anterior en un
  push a `main`, y se los pasa a `--mutate`. Si no cambió ninguno, el paso no
  corre. El reporte se sube como artefacto, aunque el paso falle.
- **Completo cada noche**, a las 21:00 UTC, en
  `.github/workflows/mutation-testing-nightly.yml`. También se puede disparar a
  mano. El reporte se publica en GitHub Pages aunque el puntaje quede bajo el
  umbral, y el último paso falla en ese caso.
- `ignoreStatic: true`, por las constantes y los esquemas de zod que se evalúan
  al importar cada módulo.

Lo que cambia en este repo:

- **No se mutan los tests ni `src/cli/`.** Los tests viven junto a su código,
  así que `mutate` los excluye. `src/cli/` tampoco entra en la cobertura: solo
  lee el entorno y llama a un job, que es lo que se prueba.
- **El sitio de Pages es solo el reporte.** mistorias-web reconstruye su sitio
  en cada corrida porque Pages admite un solo despliegue por repo. Este repo no
  tenía sitio, así que el workflow despliega una carpeta con el reporte en
  `reporte-mutacion/`.
- **vitest no se fija en 4.1.** mistorias-web lo fijó porque el runner 10.0 no
  corría tests con vitest 5. Con el runner 10.1.1 y vitest 5.1.1 sí los corre
  (unos 3 tests por mutante), así que la regla de Dependabot no hace falta acá.
- **Stryker no ve el `tsconfig.json`.** Stryker lo reescribe en su copia del
  repo con la API de JavaScript de TypeScript, y TypeScript 7 ya no la trae. Ese
  paso solo hace falta con `extends` o referencias entre proyectos, que este
  tsconfig no tiene, y vitest no lo lee. Por eso `ignorePatterns` lo deja fuera
  de la copia.

## Consecuencias

- La primera corrida completa da un puntaje de 89,84 % y tarda unos 6 minutos en
  una Mac. Por eso en la CI solo se mutan los archivos cambiados.
- Dos archivos ya están bajo el umbral: `src/application/propose.ts` (74,19 %) y
  `src/infrastructure/buffer/rate-limit.ts` (60 %). Un PR que toque alguno falla
  hasta que se refuercen sus tests. Es el mismo costo que acepta mistorias-web.
- GitHub Pages tiene que estar activado en el repo con «GitHub Actions» como
  fuente. Lo activa una persona con permisos de administración, igual que los
  environments ([docs/configuracion-inicial.md](../configuracion-inicial.md)).
- Si Stryker vuelve a necesitar el tsconfig, o el repo suma `extends`, hay que
  quitar `ignorePatterns` y revisar si Stryker ya soporta TypeScript 7.

## Verificación

1. `pnpm mutation-test --mutate src/domain/broadcast/cancel-window.ts` termina
   con un puntaje y deja el reporte en `reports/mutation/index.html`.
2. En un PR que cambie un `.ts` de `src/`, la CI corre «Mutation testing de los
   archivos modificados» y sube el artefacto `reporte-mutacion`.
3. En un PR que solo cambie tests o documentación, ese paso no corre.
4. Al disparar «Mutation testing nocturno» a mano, el resumen del job enlaza
   `<url-de-pages>/reporte-mutacion/`, que abre el reporte sin descargar nada.
