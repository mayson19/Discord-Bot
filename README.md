# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14**.

## Comandos

| Comando | Qué hace |
|---|---|
| `/game formato jugador1 jugador2 … [equipos]` | Crea una partida. Equipos **aleatorios** o **equilibrados** por puntos. Formatos: 2s, 4s, 6s, 8s y 10s. |
| `/cola formato [equipos]` | Abre una cola con botón **Unirme**. Cuando se llena, crea la partida sola. |
| `/perfil [usuario]` | Puntos, puesto, victorias, rachas, mejor compañero y últimas partidas. |
| `/leaderboard` | Clasificación con podio, victorias, derrotas y porcentaje. |
| `/puntos [usuario]` | Muestra los puntos de un jugador y su puesto. |
| `/settings` | Panel de administración (solo admins y staff). |
| `/restaurar archivo` | Restaura una copia de seguridad (solo admins). |
| `/call` | Te dice cuál es tu categoría privada. |
| `/callate @usuario` | (Corona y Jefes) Le mueve a la llamada **CALLATE PESAO** (categoría *six seven*), el bot entra y le dice «¡cállate, pesao!», sale, vuelve a donde estaba y se borran la llamada y la categoría. El audio está en `assets/callate.ogg`. |
| `/move [partida]` | Mueve a cada equipo de la última partida abierta a las llamadas **Team 1** y **Team 2** (las crea si no existen). También con el botón **🔊 Mover a las calls** de la partida. **↩️ Volver a juntar** devuelve a cada uno a su llamada anterior y **borra las llamadas Team 1 y Team 2**. Al poner el resultado o cancelar la partida, el bot devuelve a todos a su llamada y **borra las llamadas Team 1 y Team 2**. |
| `/mute todos` · `/mute usuario` | Mutea en la llamada de voz **Among Us** (a todos o a una persona). |
| `/unmute todos` · `/unmute usuario` | Desmutea. |

### Among Us

`/mute` busca un canal de voz cuyo nombre contenga "Among Us". El mensaje trae botones para **mutear y desmutear a todos** rápido entre rondas. Con todos muteados, quien entre a la llamada se mutea solo, y quien salga se desmutea solo (si no, se quedaría muteado en todo el servidor). Lo pueden usar los admins, el staff y quien tenga el permiso **Silenciar miembros**.

### Partidas

1. `/game` reparte a los jugadores en dos equipos al azar y publica un mensaje con los equipos.
2. Al acabar, quien creó la partida, un admin o un rol autorizado pulsa **📝 Poner resultado** y escribe las rondas de cada equipo. También se puede **Cancelar**.
3. Puntos (configurables en `/settings`), siendo *diferencia* las rondas de ventaja del ganador:
   - Cada jugador del equipo ganador: **+1000 + 50 × diferencia**
   - Cada jugador del equipo perdedor: **−500 − 50 × diferencia**
   - **Rachas**: quien gana y llega a 3 victorias seguidas (o más) suma **+100** extra (configurable).
4. El mensaje de resultados trae **🔁 Revancha** (mismos equipos) y **🔀 Rebarajar equipos**.
5. A cada jugador le llega un **mensaje privado** con su resultado: puntos ganados o perdidos, puesto en la tabla (si sube o baja), racha, si gana o pierde el rol TOP 3, la tabla y un gif. Si alguien tiene los MD cerrados, simplemente no le llega.

### Canales privados de staff

Al arrancar, el bot crea la categoría **🔒 Bot · Staff** con dos canales que solo ven los admins y los roles de staff:

- **📋-registro**: resultados, cancelaciones, cambios de puntos y de ajustes, y quién los hizo.
- **💾-copias**: una copia de seguridad diaria de todos los puntos (archivo `.json`). Se restaura con `/restaurar`.
- **⚙️-settings**: mensaje fijo con un botón por apartado; abre el panel de `/settings` solo para quien lo pulsa.

### Paneles fijos

- **#amongus**: mensaje fijo con **Mutear a todos**, **Desmutear a todos** y un menú para mutear o desmutear a una persona. Si ya existe un canal `#amongus`, se usa ese; si no, el bot lo crea dentro de la categoría privada del staff.
- **#crear-calls**: lo ven los **Jefes** (y el staff). Con **Crear mi categoría** el bot monta una categoría privada con un chat y dos salas de voz, y tres roles propios:
  - **👑 dueño**: quien la crea; tiene todos los permisos dentro (mover, mutear, borrar mensajes…).
  - **🎟️ acceso**: entra a las salas y escribe en el chat.
  - **👀 lectura**: solo lee el chat.

  En el chat de la categoría hay un único mensaje con el menú **¿Qué quieres hacer?**. Solo el dueño puede usarlo para dar o quitar acceso, meter gente en una sala, moverla o echarla, **cambiar los nombres** (categoría, chat y salas) y el **máximo de personas por sala**, y **cerrar la categoría**, que lo borra todo: la categoría, todos sus canales (también los que haya creado el dueño a mano) y los tres roles. Al arrancar, el bot borra también las categorías vacías que se hayan quedado colgadas (🔒 … o *six seven*). Una categoría por persona. Quién puede crear se cambia en `/settings` → Roles (por defecto, el rol que se llame "Jefes"; si no existe, el bot lo crea).

- **#crear-partida**: lo ve todo el mundo, pero solo escribe el bot. Los **Jefes** pulsan el formato (2s…10s), eligen equipos aleatorios o equilibrados y marcan a los jugadores; la partida se publica en el canal. Si ya existe un canal `#crear-partida`, se usa ese.

El bot necesita los permisos **Gestionar roles**, **Gestionar canales**, **Mover miembros** y **Silenciar miembros** (o Administrador), y su rol debe estar por encima de los roles que da.

### Quién puede hacer qué

- **👑 Corona** (el rol que se llame "👑" o "corona"; si no hay, el rol más alto) y el dueño del servidor: los **únicos** que pueden cambiar puntos, corregir o anular resultados, reiniciar el ranking, cambiar los valores de puntos y usar `/restaurar`. Se cambia en `/settings` → Inicio (solo la corona).
- **Jefes**: todos los comandos menos `/settings`: crear y gestionar cualquier partida, `/cola`, `/move`, mutear en Among Us, #crear-calls y #crear-partida.
- **Staff**: abre `/settings` (sin poder tocar puntos).

### Panel `/settings`

Mensaje privado con un menú de secciones. Lo pueden abrir quienes tengan **Gestionar servidor** y los roles de staff.

- **🛡️ Roles y permisos**: roles de staff, roles que pueden crear partidas, roles que pueden gestionar cualquier partida y roles que pueden crear categorías privadas.
- **🏆 Rol TOP 3**: rol que el bot da automáticamente a los tres primeros (y quita al bajar). Se puede crear desde el panel. El rol del bot debe estar por encima.
- **🎯 Puntos**: puntos por ganar, perder y por ronda, bonus de racha; **reiniciar toda la tabla** (puntos y estadísticas de todos a cero; antes guarda una copia).
- **📋 Registro y copias**: ver los canales privados, hacer una copia al momento o volver a crear los canales.
- **👥 Jugadores**: cambiar los puntos de alguien (valor exacto o `+200` / `-200`), quitarlo de la tabla o **reiniciar a varios a la vez** (puntos, victorias, derrotas y rachas). El historial de partidas no se borra: simplemente deja de contar para ellos.
- **🎮 Partidas**: corregir el resultado de las últimas partidas (recalcula los puntos) o anularlas (devuelve los puntos).

Todo se guarda en `data/db.json`.

## Tenerlo encendido 24/7 en un servidor (gratis con Oracle Cloud)

En un servidor Linux (Ubuntu) basta con ejecutar:

```bash
curl -fsSL https://raw.githubusercontent.com/mayson19/Discord-Bot/refs/heads/claude/compassionate-archimedes-ci5ycr/scripts/instalar-servidor.sh | bash
```

El script instala Node.js, descarga el bot, pide el token y los IDs (solo la primera vez) y lo deja como servicio: se enciende solo al arrancar el servidor y se reinicia si falla. Para **actualizar** el bot, vuelve a ejecutar el mismo comando; conserva el `.env` y los puntos.

- Ver lo que hace: `sudo journalctl -u discord-bot -f`
- Reiniciar: `sudo systemctl restart discord-bot`
- Apagar: `sudo systemctl stop discord-bot`

> El repositorio tiene que ser público para que el servidor pueda descargarlo. El token nunca se sube: está en `.env`, que git ignora.
