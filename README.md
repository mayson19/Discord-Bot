# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14**.

## Comandos

| Comando | Qué hace |
|---|---|
| `/game formato jugador1 jugador2 …` | Crea una partida con dos equipos aleatorios. Formatos: 2s, 4s, 6s, 8s y 10s. |
| `/leaderboard` | Clasificación con podio, victorias, derrotas y porcentaje. |
| `/puntos [usuario]` | Muestra los puntos de un jugador y su puesto. |
| `/settings` | Panel de administración (solo admins y staff). |
| `/move [partida]` | Mueve a cada equipo de la última partida abierta a las llamadas **Team 1** y **Team 2** (las crea si no existen). También con el botón **🔊 Mover a las calls** de la partida. **↩️ Volver a juntar** devuelve a cada uno a su llamada anterior. |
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
4. El mensaje de resultados trae **🔁 Revancha** (mismos equipos) y **🔀 Rebarajar equipos**.

### Panel `/settings`

Mensaje privado con un menú de secciones. Lo pueden abrir quienes tengan **Gestionar servidor** y los roles de staff.

- **🛡️ Roles y permisos**: roles de staff, roles que pueden crear partidas y roles que pueden gestionar cualquier partida.
- **🏆 Rol TOP 3**: rol que el bot da automáticamente a los tres primeros (y quita al bajar). Se puede crear desde el panel. El rol del bot debe estar por encima.
- **🎯 Puntos**: puntos por ganar, perder y por ronda; reiniciar el ranking.
- **👥 Jugadores**: cambiar los puntos de alguien (valor exacto o `+200` / `-200`) o quitarlo de la tabla.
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
