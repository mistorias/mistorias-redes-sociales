# Monitoreo de la difusión

> **Estado: diseño, todavía no implementado.** Se implementa en un PR aparte,
> después de los jobs `difundir` y `registrar`. Este documento fija lo que ese
> PR tiene que cumplir.

## Principio: nada es urgente

La difusión es semanal. Una historia que sale unas horas tarde no le cuesta nada
a nadie, así que **ninguna alerta exige actuar de inmediato**. No hay guardia,
ni llamadas, ni SMS. Todo llega como correo y se lee en horario normal.

Lo único con hora fija es la ventana de cancelación de 60 segundos, y la abre
quien hace disponible la propuesta, es decir, alguien que ya está mirando.

## Con qué se monitorea

Solo GitHub, sin costo en un repo público:

- **GitHub Actions**: los workflows `proponer`, `difundir` y `registrar` ya
  quedan en rojo al fallar. Un workflow aparte, el **vigía**, revisa lo que
  ninguno de ellos puede ver: algo que no ocurrió.
- **Issues**: las alertas se concentran en **un solo issue** con la etiqueta
  `monitoreo`. Si ya hay uno abierto, la alerta es un comentario nuevo en él.
  Así un problema que se repite no llena el repo.
- **Correo de GitHub**: es el aviso. No hay servicios externos.

## Flujo

```mermaid
flowchart TD
  subgraph Detectan
    A[proponer, difundir, registrar<br/>terminan en rojo]
    B[Vigía<br/>08:00 y 20:00 hora de Lima<br/>compara el feed con el repo]
  end

  A --> C{¿Hay un issue<br/>monitoreo abierto?}
  B -->|encuentra algo atrasado| C
  C -->|no| D[Abre el issue<br/>con el enlace a la ejecución]
  C -->|sí| E[Agrega un comentario<br/>al issue existente]
  D --> F[Correo de GitHub]
  E --> F
  F --> G[Lo lees en horario normal]
  G --> H[Resuelves y cierras el issue]
```

El job que abre el issue es aparte y tiene `issues: write` y nada más. Así
`difundir` no gana permisos que no necesita
([ADR 0004](adr/0004-credenciales-y-minimo-privilegio.md)).

## Cuándo hay alerta

| Evento                                                              | Umbral    | Por qué importa                                                        |
| ------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------- |
| `proponer` falla (feed caído, historia sin imagen, App sin permiso) | al fallar | Sin propuesta no hay difusión de esa semana.                           |
| Historia publicada sin propuesta ni PR abierto                      | 24 h      | Es el caso que `proponer` no ve si deja de correr.                     |
| Propuesta sin hacer disponible (merge)                              | 36 h      | La historia se enfría; decidir fusionar o cerrar es tuyo.              |
| `difundir` falla o se cancela sin que lo hayas pedido               | al fallar | Puede haber borradores sueltos en Buffer.                              |
| Un post queda sin resolver: agendado tras el tope o desconocido     | al fallar | Es el único caso que necesita una persona: hay que mirar Buffer.       |
| Difusión agendada sin PR de registro                                | 12 h      | Salió algo y nadie lo ha registrado.                                   |
| El propio vigía deja de correr                                      | —         | GitHub desactiva los workflows programados tras 60 días sin actividad. |

El vigía corre dos veces al día, a las **08:00 y 20:00 hora de Lima** (13:00 y
01:00 UTC). Los umbrales son constantes del código: se cambian con un PR.

### Lo que no genera alerta

- Una cancelación que pediste a propósito durante la ventana.
- Historias publicadas antes de `BROADCAST_SINCE`.
- Una propuesta que ya tiene su PR abierto y dentro del umbral.

### Lo que este diseño no vigila

- **El vencimiento de la llave de Buffer.** Buffer no deja leerlo. Cubre el
  recordatorio de calendario de la
  [configuración inicial](configuracion-inicial.md#1-llave-de-buffer), más el
  correo de Buffer. Si vence igual, `difundir` falla y el evento de arriba
  avisa.
- **Que el vigía mismo funcione.** Mientras haya una difusión por semana, la
  actividad del repo mantiene activos los workflows programados.

## Dónde llegan los avisos

En tu cuenta de GitHub, `Settings → Notifications`:

1. **Actions**: activa el correo y elige _Send notifications for failed
   workflows only_.
2. En este repo, **Watch → Custom**: marca _Issues_.

Con eso, un workflow en rojo y un comentario nuevo en el issue `monitoreo`
llegan al correo. Si algún día hace falta salir de GitHub, se puede añadir un
aviso a Telegram o Slack con un webhook gratuito, sin cambiar lo anterior.
