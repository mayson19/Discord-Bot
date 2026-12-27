# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14**.

## Comandos

| Comando | Qué hace |
|---|---|
| `/admins quitar` · `restaurar` | Solo la corona. Quita **Administrador** a los roles que lo tienen (menos los que solo tienes tú; si el 👑 lo comparte más gente, también cambia) y les da **todos los demás permisos**: pueden hacer lo mismo, pero ya no se saltan los permisos de las calls. Crea la call **MegaSigmaPriv67** cerrada para ellos (si entran de alguna forma, el bot les echa). En los canales privados y en los de solo lectura se les da acceso, como tenían. Pide confirmación antes y `/admins restaurar` lo deja todo como estaba. El rol del bot tiene que estar por encima de esos roles y tener Administrador. |
| `/castigo poner usuario tiempo [motivo]` · `quitar` · `lista` | Castigo (solo admins): le manda a la call **⛓️ Castigo** (la crea el bot) donde escucha pero no habla. Si se va a otra call, vuelve al castigo. Tiempo: `30s`, `10m`, `2h`, `1d` (máximo 24 h). Al acabar, vuelve a la call en la que estaba. Sigue contando aunque se reinicie el bot. Necesita **Mover miembros** y **Gestionar canales**. |
| `/mote poner usuario mote` · `quitar` · `lista` | Motes fijos (solo admins). Si la persona se cambia el apodo, el bot se lo vuelve a poner al momento (también al arrancar y si sale y vuelve a entrar). `/mote quitar` le devuelve su nombre. Necesita **Server Members Intent** activado y que el bot tenga **Gestionar apodos** con su rol por encima. Al dueño del servidor no se le puede cambiar (Discord no lo deja). |
| `/blacklist añadir usuario (o id) [motivo] [gif] [enlace_gif]` · `quitar` · `lista` | Lista negra (solo admins). Le llega un mensaje privado («Te han mandao a tomar por culo de Plebeyos 2.0…») con el motivo y, si quieres, un GIF subido o un enlace de Tenor/Giphy, y se le banea. Si alguien le quita el ban, el bot le vuelve a banear; si aun así entra, le echa al momento. `/blacklist quitar` le saca de la lista y le quita el ban. Queda todo en #📋-registro. El bot necesita el permiso **Banear miembros**. |
| `/game formato jugador1 jugador2 … [equipos]` | Crea una partida. Equipos **aleatorios** o **equilibrados por nivel** (según la lista de niveles del admin). Formatos: 2s, 4s, 6s, 8s y 10s. |
| `/cola formato [equipos]` | Abre una cola con botón **Unirme**. Cuando se llena, crea la partida sola. |
| `/perfil [usuario]` | Puntos, puesto, victorias, rachas, mejor compañero, últimas partidas, MVPs, fichas, títulos de temporada y **logros**. |
| `/vs rival [jugador]` | Cara a cara entre dos personas: cuántas veces han jugado juntos y en contra, quién gana más y últimos encuentros. |
| `/fichas` | Tus fichas de apuestas, el ranking de los más ricos y **200 fichas gratis al día**. |
| `/temporada` | Temporada actual, cuándo acaba, quién va ganando y campeones anteriores. |
| `/page` | Enlace a la web del servidor (tabla, perfiles, partidas y panel). Si la web aún no está encendida, lo avisa solo a quien lo usa. |
| `/torneo subir` · `/torneo ranking` · `/torneo puntos` | Tournament tracker: subir tu puesto en un torneo de Fortnite con una captura, ver el ranking de torneos y cómo se puntúa. |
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
   Para empezar, **alguien de cada equipo tiene que darle a ✅ Listo** (en Discord o en la web). Si la partida la creó un admin, basta con que le dé él. Hasta entonces no se puede poner el resultado, mover a las calls ni apostar.
2. Al acabar, quien creó la partida, un admin o un rol autorizado pulsa **📝 Poner resultado** y escribe las rondas de cada equipo. También se puede **Cancelar**.
   Se juega a **5** rondas: valen 5-0, 5-1, 5-2 y 5-3. Si se llega a **4-4**, se gana por **2 de diferencia**: 6-4, 7-5, 8-6, 9-7… Cualquier otro resultado (5-4, 6-3…) se rechaza.
3. Puntos (configurables en `/settings`), siendo *diferencia* las rondas de ventaja del ganador:
   - Cada jugador del equipo ganador: **+1000 + 50 × diferencia**
   - Cada jugador del equipo perdedor: **−500 − 50 × diferencia**
   - **Rachas**: quien gana y llega a 3 victorias seguidas (o más) suma **+100** extra (configurable).
   - **Nadie baja de 0**: si al perder te tocaría quedar en negativo, te quedas en 0 (y si la partida se anula o se corrige, se te devuelve justo lo que se te quitó).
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
  - **🔊 Con la gente de la call**: el bot añade a todos los que están en tu call (o en todas las calls si no estás en ninguna, menos la de AFK). Desmarcas a quien no juegue, eliges aleatorios o equilibrados y creas. El formato sale solo del número de jugadores (tiene que ser par, de 2 a 10). En la web, en «Crear partida», está el botón **🔊 Añadir a los que están en la call**.
- **🕵️ Chivato** (#🕵️-chivato, lo crea el bot): publica cuando alguien se cambia la foto (de Discord o del servidor, con imagen «antes → ahora»), el nombre, el nombre de usuario o el apodo, y cuando alguien con mote fijo intenta quitárselo. Se activa o desactiva en la web → Admin → Temporadas y extras. Necesita **Server Members Intent**.
- **📝 Añadir partida ya jugada** (web → Admin → Partidas): para partidas que se jugaron sin apuntarse. Eliges los dos equipos, el resultado y cuándo fue (hasta 90 días atrás); los puntos se aplican como en una partida normal, sin apuestas ni MVP. Sale en las partidas como «añadida a mano» y se puede corregir o anular.
- **⚖️ Niveles (equipos equilibrados)**: los equipos equilibrados se hacen con una lista de niveles de mejor a peor (no con los puntos). Cada nivel tiene un **valor** y el bot reparte para que los dos equipos sumen lo más parecido posible. La primera vez se rellena sola buscando por nombre: mayson / sanchez **100**, copi **60**, modzy **50**, taufik **35**, asier **25**, veli **15**, soby **5**. Se cambia en la web → Admin → **⚖️ Niveles** (valor, subir, bajar, «= arriba» para poner a dos al mismo nivel, quitar y añadir). Quien no está en la lista vale 0, y la partida avisa de quién falta. Cada equipo muestra su nivel total.

El bot necesita los permisos **Gestionar roles**, **Gestionar canales**, **Mover miembros** y **Silenciar miembros** (o Administrador), y su rol debe estar por encima de los roles que da.

### Apuestas con fichas

Cada partida sale con los botones **🔵 Apostar Team 1** y **🔴 Apostar Team 2**. Puede apostar cualquiera que **no juegue** esa partida, una vez por partida.
- Todo el mundo empieza con **1000 fichas** y puede reclamar **200** al día con `/fichas`. Las fichas no tienen nada que ver con los puntos de la tabla y no se borran al cambiar de temporada.
- Quien acierta se lleva **el doble** de lo apostado. Si la partida se cancela o se anula, se devuelven. Si se corrige el resultado, se recalculan.
- Las apuestas se cierran a los **10 minutos** de crear la partida o al pulsar **Mover a las calls**.

### MVP de la partida

Al poner el resultado sale una votación: solo votan los jugadores y no vale votarse a uno mismo. Se cierra a los 10 minutos o cuando han votado todos. El más votado (o los empatados) se lleva **+100 puntos** (se cambia en `/settings` → ✨ Extras). Si se anula la partida, se quita el bonus.

### Logros

`/perfil` enseña las medallas conseguidas (🎮 Debut, 🔥 En racha, 💀 Follao, 🧹 Paliza, ⭐ MVP, 👑 Campeón, 🎰 Apostador…) y las siguientes por conseguir. Cuentan **todas** las partidas, aunque se reinicie la tabla o cambie la temporada. Los logros nuevos también llegan en el mensaje privado de fin de partida.

### 🏆 Salón de la fama: MVP de la semana y temporadas

El bot crea el canal **#🏆-salón-de-la-fama** (todos lo ven, solo escribe el bot).
- **Tabla**: en ese canal hay **una captura de la tabla de la web** (la de «Leaderboard») con el premio de los tres primeros (**5€, 3€ y 2€**). Se actualiza sola cada vez que cambian los puntos, editando el mismo mensaje y sin avisar a nadie. La captura la hace el propio servidor con un navegador invisible que instala `instalar-servidor.sh`; al actualizar el bot dice si la captura funciona (✅ o ❌).
- **MVP de la semana**: cada **domingo a las 21:00** (hora de España), quien más puntos haya ganado en los últimos 7 días se lleva el rol **⭐ MVP de la semana** hasta el domingo siguiente.
- **Temporadas**: el **día 1 de cada mes** se cierra la temporada: se guarda el podio, se anuncia, el primero se lleva el rol **👑 Campeón de temporada** y **la tabla vuelve a 0** (antes se hace una copia). Los logros, las fichas y el historial se mantienen. Se puede desactivar o cerrar a mano en `/settings` → ✨ Extras (solo la corona).

### 🏁 Tournament tracker (torneos de Fortnite)
- Cada jugador sube su puesto con `/torneo subir` (tipo de torneo, puesto, captura y, si es en equipo, hasta 3 compañeros) o desde la web, en **Torneos**.
- El resultado llega a **#🏁-revisar-torneos** (solo staff) con la captura y los botones **Aprobar / Rechazar**. Al aprobarlo se publica en **#🏁-torneos** y a los jugadores les llega un MD; si se rechaza, le llega el motivo.
- Puntos = **puntos del puesto × multiplicador del torneo**. En equipo, cada uno se lleva los puntos. Es un ranking aparte de la tabla de partidas.
  - Multiplicador: ×0.4 Shop / Ranked / OG Cups · ×1.0 Cash, Victory, Div Cups, Solo Series Quals, PS Cup, RES Opens/PI/Heats · ×1.2 Div Cup Finals, RES Qual Finals, FNCS Heats, Solo Series Final · ×1.4 FNCS Major Finals, RES Champs, Summit UB/LB · ×1.6 Summit Final, Global Champs.
  - Puesto: Top 1 = 10.000 · Top 3 = 7.500 · Top 10 = 5.000 · Top 25 = 3.000 · Top 50 = 2.000 · Top 100 = 1.000 · Top 250 = 600 · Top 500 = 400 · Top 1000 = 250 · Top 2500 = 120 · Top 5000 = 50. Más allá del 5000 no puntúa.
- El **staff** puede añadir resultados **sin captura** y para cualquier jugador (en `/torneo subir` con la opción `jugador`, o en la web): quedan aprobados directamente.
- No se puede subir dos veces el mismo resultado, y cada jugador puede tener como mucho 5 pendientes. Las capturas se guardan en `data/torneos/`.

### Bienvenidas

Cuando entra alguien nuevo, el bot manda una **imagen** con su foto, su nombre y su número de miembro al canal de bienvenidas (el que se llame "bienvenida", el canal de sistema del servidor o, si no hay, crea **#👋-bienvenida**). Se cambia el canal y se ve un ejemplo en `/settings` → ✨ Extras.

> ⚠️ Para que funcione hay que activar **Server Members Intent** en el [Developer Portal](https://discord.com/developers/applications) → tu bot → **Bot** → *Privileged Gateway Intents*, guardar y reiniciar el bot. Si no está activado, el bot funciona igual pero sin bienvenidas (lo avisa al arrancar).

### Quién puede hacer qué

- **👑 Corona** (el rol que se llame "👑" o "corona"; si no hay, el rol más alto) y el dueño del servidor: los **únicos** que pueden cambiar puntos, corregir o anular resultados, reiniciar el ranking, cambiar los valores de puntos, cerrar temporadas, cambiar el bonus del MVP y usar `/restaurar`. Se cambia en `/settings` → Inicio (solo la corona).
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
- **✨ Extras**: temporadas (cierre mensual sí/no, cerrar ahora), bonus del MVP, elegir el MVP de la semana ya, activar o desactivar apuestas y bienvenidas, canal de bienvenidas y ver cómo queda la imagen.

Todo se guarda en `data/db.json`.

## Web: tabla y panel de administración

El bot sirve su propia web (por ejemplo `https://bot.droppilotcalc.com`):

- Se entra con Discord. Si estás en el servidor ves la tabla (temporada, semana y fichas), las partidas, las temporadas, tu perfil con logros y tus fichas. Si no estás, sale un aviso.
- Cualquier miembro puede **crear partidas** desde la web (tiene que jugarla él; si en `/settings` hay roles en «Crean partidas», solo esos) y **votar el resultado**: uno de cada equipo pone el marcador. Si los dos ponen lo mismo, cuenta al momento y se publica en Discord. Si no coincide (por ejemplo, los dos dicen que han ganado), la partida queda **en disputa** y la corona elige en el panel qué resultado vale o lo pone a mano.
- Si eres el dueño del servidor o tienes el rol de corona, sale además **🛡️ Administración**: cambiar puntos y fichas, quitar o reiniciar jugadores, crear, cerrar, anular o cancelar partidas, todos los ajustes de `/settings`, temporadas y MVP de la semana, roles y canales, anuncios, categorías privadas, copias de seguridad y el registro de lo último que ha pasado. Todo se aplica al momento en Discord.

Para activarla (una vez, en el servidor):

1. Developer Portal > tu aplicación > **OAuth2**: copia el **Client Secret** y en **Redirects** añade `https://TU-DIRECCION/auth/callback`.
2. Ejecuta `scripts/activar-web.sh` (pide el secreto y la dirección, crea el túnel de Cloudflare y reinicia el bot).

La web solo escucha dentro del servidor (127.0.0.1) y sale a internet por el túnel, así que no hay que abrir puertos.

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
