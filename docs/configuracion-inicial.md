# Configuración inicial

Todo lo que hay que crear a mano, fuera del código, para que el flujo de
[difusión](adr/0003-flujo-de-difusion-automatica.md) funcione. Sirve para
dejarlo listo la primera vez y para rehacerlo si se pierde una credencial, se
cambia de cuenta o se monta el flujo en otro repo.

La regla que ordena todo es el **mínimo privilegio**
([ADR 0004](adr/0004-credenciales-y-minimo-privilegio.md)): cada job ve una sola
credencial, guardada en un _environment_ que solo admite despliegues desde
`main`. Ningún secreto se guarda a nivel de repositorio.

**Todo se configura en `mistorias-redes-sociales`**: los tres environments, sus
secrets y las variables. Ahí corren todos los jobs, y un workflow solo puede
leer los environments de su propio repo. `mistorias-contenido` no lleva ningún
environment ni secret: solo recibe la instalación de la App **registro** (paso
2), y eso es lo que permite al job `registrar` abrirle PRs desde aquí.

## Resumen: qué va dónde

| Qué                                                     | Tipo     | Dónde vive (en este repo) | Lo usa                 |
| ------------------------------------------------------- | -------- | ------------------------- | ---------------------- |
| `BUFFER_API_KEY`                                        | secret   | environment `buffer`      | `difundir`, smoke test |
| `BUFFER_ORGANIZATION_ID`                                | variable | repositorio               | `difundir`, smoke test |
| `SOCIAL_PROPOSALS_BOT_CLIENT_ID`                        | variable | environment `propuestas`  | `proponer`             |
| `SOCIAL_PROPOSALS_BOT_PRIVATE_KEY`                      | secret   | environment `propuestas`  | `proponer`             |
| `SOCIAL_RECORD_BOT_CLIENT_ID`                           | variable | environment `registro`    | `registrar`            |
| `SOCIAL_RECORD_BOT_PRIVATE_KEY`                         | secret   | environment `registro`    | `registrar`            |
| `BROADCAST_CANCEL_WINDOW_SECONDS` (opcional, 10 a 3600) | variable | repositorio               | `difundir`             |
| `SITE_FEED_URL` (opcional, para probar con otro feed)   | variable | environment `propuestas`  | `proponer`             |

Los nombres son exactos: los workflows los leen tal cual. Crear un secreto con
otro nombre falla en silencio, porque el workflow lo ve vacío.

## 1. Llave de Buffer

Es una **Personal Access key**, no un App Client: Mistorias solo difunde en sus
propios canales y OAuth no aporta nada
([ADR 0004](adr/0004-credenciales-y-minimo-privilegio.md)).

1. Entra a Buffer con la cuenta de Mistorias, a `Settings → API`
   (<https://publish.buffer.com/settings/api>), y elige **Create a new API
   key**.
2. Ponle un nombre que diga para qué es, por ejemplo `mistorias-difusion`.
3. **Expiración: 90 días.** Buffer avisa por correo cuando una llave vence, pero
   pon además un recordatorio en tu calendario unas 2 semanas antes (a los ~76
   días). Una llave vencida detiene la difusión.
4. **Permisos.** Vienen todos marcados: desmarca todos menos estos tres.

   | Permiso        | Para qué lo usa el código                              |
   | -------------- | ------------------------------------------------------ |
   | `posts:read`   | Leer un post y consultar su estado.                    |
   | `posts:write`  | Crear el borrador, agendarlo y borrarlo si se cancela. |
   | `account:read` | Listar los canales de la organización.                 |

   No marques `channels:write`, `account:write`, `assets:*`, `ideas:*`,
   `snippets:*`, `notes:*`, `insights:read` ni `engagements:*`: ninguna
   operación del cliente los toca (la imagen viaja como URL pública, no se
   sube).

5. Copia la llave **al crearla**: Buffer no la vuelve a mostrar.
6. Guárdala como secret `BUFFER_API_KEY` del environment `buffer` (paso 3).

Buffer no documenta qué permiso exige cada operación; la tabla de arriba es el
mínimo que se espera. Si una operación responde `forbidden`, agrega **solo** el
permiso que falte y anótalo aquí:

- Si falla al listar canales, agrega `account:read` (ya incluido).
- Si falla al crear un borrador con imagen, agrega `assets:write`.

El plan gratuito permite **una sola llave**. Al generar una nueva, la anterior
se revoca desde la misma pantalla.

## 2. GitHub Apps

Los PRs los abren dos GitHub Apps distintas, ninguna de las cuales es la que usa
mistorias-web para el contenido. Dos Apps y no una para que una clave
comprometida no llegue a los dos repos
([ADR 0004](adr/0004-credenciales-y-minimo-privilegio.md)).

| App            | Nombre en GitHub       | Se instala solo en         |
| -------------- | ---------------------- | -------------------------- |
| **propuestas** | `mistorias-propuestas` | `mistorias-redes-sociales` |
| **registro**   | el que elijas, único   | `mistorias-contenido`      |

El nombre de una App es único en todo GitHub y no puede coincidir con una cuenta
existente (`propuestas` ya lo es). Por eso el flujo se configura con el **Client
ID**, no con el nombre.

La columna «Se instala solo en» dice a qué repo da acceso la App, no dónde se
guardan sus credenciales: las dos se guardan en environments de
`mistorias-redes-sociales` (paso 3).

Para cada una, en la organización `mistorias`:

1. `Settings → Developer settings → GitHub Apps → New GitHub App`.
2. Ponle nombre y una _Homepage URL_ (la del repo sirve).
3. Desmarca **Webhook → Active**: no recibe eventos.
4. En **Repository permissions** marca solo:
   - `Contents`: Read and write.
   - `Pull requests`: Read and write.
   - (`Metadata: Read-only` queda marcado solo.)
5. En **Where can this GitHub App be installed?** elige _Only on this account_.
6. Crea la App. En su página, copia el **Client ID**.
7. En _Private keys_, elige **Generate a private key**. Se descarga un `.pem`:
   es la única copia, guárdalo ya en el secret (paso 3) y borra el archivo.
8. En _Install App_, instálala en la organización con **Only select
   repositories** y elige solo el repo de la tabla.

Ninguna hace merge: solo abren PRs. Conviene que la protección de `main` de los
dos repos exija revisión.

## 3. Environments, secrets y variables

Solo en `mistorias-redes-sociales`: `Settings → Environments`. Cada environment
pertenece al job que lo usa:

| Environment  | Job que lo usa             | Qué guarda                        |
| ------------ | -------------------------- | --------------------------------- |
| `propuestas` | `proponer` (cron)          | Credenciales de la App propuestas |
| `buffer`     | `difundir` y el smoke test | La llave de Buffer                |
| `registro`   | `registrar`                | Credenciales de la App registro   |

Para cada uno:

1. `New environment` con el nombre exacto: `buffer`, `propuestas` o `registro`.
2. En **Deployment branches and tags** elige _Selected branches and tags_ y
   agrega la regla `main`. Sin esto, una rama cualquiera podría leer el secret.
3. No agregues _required reviewers_: la difusión se autoaprueba y la decisión ya
   ocurrió en el PR de propuesta
   ([ADR 0003](adr/0003-flujo-de-difusion-automatica.md)).
4. Agrega lo que dice el resumen de arriba:
   - `buffer`: secret `BUFFER_API_KEY`.
   - `propuestas`: variable `SOCIAL_PROPOSALS_BOT_CLIENT_ID` y secret
     `SOCIAL_PROPOSALS_BOT_PRIVATE_KEY` (el contenido completo del `.pem`, con
     las líneas `BEGIN` y `END`).
   - `registro`: variable `SOCIAL_RECORD_BOT_CLIENT_ID` y secret
     `SOCIAL_RECORD_BOT_PRIVATE_KEY`.

El environment `registro` va aquí aunque sus PRs se abran en
`mistorias-contenido`: el job que lo usa corre aquí, y la App ya tiene permiso
sobre el otro repo.

Con la CLI de GitHub, desde este repo, cada secret se carga sin pegarlo en
ningún lado (pide el valor o lo lee del archivo):

```sh
gh secret set BUFFER_API_KEY --env buffer
gh variable set SOCIAL_RECORD_BOT_CLIENT_ID --env registro --body "<Client ID>"
gh secret set SOCIAL_RECORD_BOT_PRIVATE_KEY --env registro < ruta/al/archivo.pem
```

A nivel de repositorio
(`Settings → Secrets and variables → Actions → Variables`):
`BUFFER_ORGANIZATION_ID`, que es el id de la organización de Buffer cuyos
canales se usan. No es un secreto. Los canales no se configuran: se listan en
cada corrida.

## 4. Protección de `main`

En los dos repos (`Settings → Branches`): exigir PR para entrar a `main` y que
pase la CI. El flujo solo abre PRs; nadie, ni los bots, escribe directo.

## 5. GitHub Pages para el reporte de mutation testing

En este repo (`Settings → Pages`): en **Source** elige _GitHub Actions_. El
workflow `Mutation testing nocturno` publica ahí el reporte cada noche
([ADR 0006](adr/0006-mutation-testing.md)). Al activarlo, GitHub crea el
environment `github-pages`, que usa el workflow: no hace falta crearlo a mano.

## 6. Comprobar que quedó bien

| Qué se comprueba                       | Cómo                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| La App **propuestas** y su environment | Lanza a mano el workflow `Proponer difusiones` (_Run workflow_). Debe terminar en verde, con «No stories published since…» o un PR abierto. |
| La llave de Buffer y sus permisos      | Lanza el [smoke test](#smoke-test-de-buffer). Debe terminar en verde, con las tres redes en «listo».                                        |
| Crear borradores con imagen            | Primera difusión real, con la ventana abierta para poder cancelar. Si falla por la imagen, revisa `assets:write` (paso 1).                  |
| La App **registro**                    | Llega con el job `registrar`: el primer PR de registro la prueba.                                                                           |
| GitHub Pages                           | Lanza a mano `Mutation testing nocturno`. El resumen del job enlaza el reporte, y el enlace lo abre sin descargar nada.                     |

Una difusión real es la única prueba completa. Hazla con una historia reciente y
atento a la ventana de cancelación.

## Smoke test de Buffer

Comprueba que la llave de Buffer responde y que cada red (X, Facebook e
Instagram) tiene su canal listo para publicar. No escribe nada en Buffer: usa la
llave del environment `buffer`, pero su cliente solo lee
([ADR 0004](adr/0004-credenciales-y-minimo-privilegio.md)). Córrelo al terminar
esta configuración, después de rotar la llave y antes de la primera difusión
real.

Desde GitHub:

1. Abre la pestaña **Actions** del repo y elige **Smoke test de Buffer** en la
   lista de workflows.
2. Pulsa **Run workflow**, deja la rama `main` y confirma. El environment
   `buffer` rechaza cualquier otra rama.
3. Abre la ejecución. Su resumen dice el estado de cada red.

Desde la terminal, con permiso de escritura en el repo:

```bash
gh workflow run smoke-test.yml --ref main
gh run watch "$(gh run list --workflow smoke-test.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
```

Cómo leer el resultado:

| Resultado                                     | Qué significa                                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Verde, las tres redes en «listo»              | La llave y los canales están bien.                                                                  |
| Rojo, alguna red «desconectado» o «sin canal» | Reconecta o conecta esa red en Buffer y vuelve a correrlo. Una difusión a esa red fallaría.         |
| Rojo, alguna red «bloqueado»                  | Buffer bloqueó el canal, por el plan o por permisos. Revísalo en Buffer.                            |
| Rojo, `401 Unauthorized`                      | La llave venció o se revocó. Rótala (abajo).                                                        |
| Rojo, `Missing environment variable …`        | Falta el secret `BUFFER_API_KEY` en el environment `buffer` o la variable `BUFFER_ORGANIZATION_ID`. |

## Difundir a mano

`difundir` arranca solo cuando se fusiona un PR de propuesta. Se lanza a mano
para los casos que eso no cubre: una propuesta que se fusionó antes de que
existiera el workflow, una difusión que falló antes de crear algo en Buffer o
una cancelada hace más de 30 días, cuando GitHub ya no deja volver a correrla
(ver [ADR 0003](adr/0003-flujo-de-difusion-automatica.md), paso 7).

No vuelve a publicar en una red que ya figura `difundido` en el registro, ni
siquiera si su PR de registro sigue abierto. Una red `fallido` sí se vuelve a
intentar.

Antes de lanzarlo, revisa en Buffer que no haya posts de esa historia agendados,
por aprobar o enviados que no estén en el registro. Pasa cuando una difusión
anterior terminó con posts sin estado final: su resumen los lista con su id. El
código no los puede ver, y lanzarlo los duplicaría.

Desde GitHub:

1. Abre la pestaña **Actions** y elige **Difundir**.
2. Pulsa **Run workflow** y deja la rama `main`.
3. Escribe el slug de la historia, el mismo del archivo
   `difusiones/<slug>.json`.
4. Marca **Revisé Buffer y no hay posts de esta historia sin registrar** y
   confirma.

Desde la terminal:

```bash
gh workflow run difundir.yml --ref main -f slug=<slug> -f buffer_revisado=true
```

Sigue el mismo camino que una difusión normal: el log de **Difundir** avisa
hasta qué hora se puede cancelar, y al terminar `registrar` abre el PR de
registro. Corre una difusión a la vez: si otra está en curso, espera. GitHub
deja una sola en espera: si llega una tercera, la que esperaba se cancela sin
haber empezado, sin tocar Buffer, y hay que lanzarla de nuevo.

## Rotar una credencial

Cada una se rota sola, sin tocar las demás: si se filtra, y de todos modos antes
de que venza.

- **Llave de Buffer** (cada 90 días, o si se filtra): repite el paso 1,
  reemplaza el secret `BUFFER_API_KEY` y corre el
  [smoke test](#smoke-test-de-buffer).
- **Clave de una App**: genera una nueva en la página de la App, reemplaza su
  secret, y borra la clave anterior ahí mismo.

## Si algo no funciona

| Síntoma                                                 | Causa probable                                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Missing environment variable …`                        | El secret o la variable tiene otro nombre, o está en otro environment.                                                |
| El job espera aprobación o no encuentra el secret       | El environment no admite la rama que lo corre: la regla `main` está mal escrita.                                      |
| `401 Unauthorized` de Buffer                            | La llave venció o se revocó. Rótala.                                                                                  |
| `forbidden` de Buffer en una operación                  | Falta un permiso de la llave (paso 1).                                                                                |
| `Bad credentials` o `Resource not accessible` en GitHub | La App no está instalada en el repo, o le falta `Contents` o `Pull requests`.                                         |
| El cron no corre                                        | GitHub desactiva los workflows programados tras 60 días sin actividad en el repo. Reactívalo en la pestaña _Actions_. |
