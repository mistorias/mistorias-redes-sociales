# Fixtures de los tests

Respuestas que el servidor falso devuelve en los tests de integración
([ADR 0005](../../docs/adr/0005-tests-de-integracion-con-servidor-falso.md)). Se
actualizan a mano cuando cambia el contrato, en un PR.

- `feed/historias.json`: el feed de la historia del 2026-11-19, armado con el
  generador de mistorias-web (`src/lib/feed/story-feed.ts`) y los datos de esa
  historia en mistorias-contenido. No es una respuesta grabada de
  `https://mistorias.pe/historias.json`, que ya está publicado: si cambia el
  contrato, se reemplaza por una respuesta real recortada a una historia. El
  nombre del archivo de la imagen es ilustrativo.
- `github/`: respuestas de la API REST de GitHub, una por archivo, reducidas a
  los campos que el código lee y con la forma de la documentación de GitHub. No
  son respuestas grabadas. `content-file.json` trae el archivo en base64 cortado
  en líneas, como lo manda GitHub.
- `buffer/`: respuestas de la API GraphQL de Buffer, una por archivo. Salen de
  las respuestas reales del spike #11, con la forma completa que Buffer
  devolvió, pero con los datos de la cuenta cambiados: ids por otros inventados,
  y correo, nombre de la cuenta, de la organización y de los canales, enlaces a
  las redes y avatares por valores de ejemplo. Cada archivo es el cuerpo de la
  respuesta, salvo `rate-limited.json`, que guarda también el estado y las
  cabeceras porque `retry-after` es lo que el código lee en el 429.
  `posts-sent.json` conserva el texto de posts que ya se publicaron. Aún no hay
  respuestas reales de los estados `error`, `sending` y `needs_approval` (issue
  #13).
- `content/difusion.json`: un registro de difusión de mistorias-contenido con la
  forma de su contrato (`docs/registro-de-difusion.md`). Todavía no existe
  ningún registro real: cuando exista, se reemplaza por uno recortado.
