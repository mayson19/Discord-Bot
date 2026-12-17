# Discord-Bot

Bot de Discord en **Node.js** con **discord.js v14** y comandos de barra (slash commands).

## Comandos

| Categoría | Comando | Descripción |
|---|---|---|
| 🛠️ Utilidad | `/ayuda` | Lista todos los comandos |
| | `/ping` | Latencia del bot |
| | `/usuario [usuario]` | Información de un usuario |
| | `/servidor` | Información del servidor |
| | `/avatar [usuario]` | Avatar de un usuario |
| 🛡️ Moderación | `/expulsar usuario [razon]` | Expulsa a un miembro |
| | `/banear usuario [razon] [borrar_dias]` | Banea a un usuario |
| | `/desbanear id` | Quita un baneo |
| | `/silenciar usuario duracion [razon]` | Aislamiento temporal (timeout) |
| | `/limpiar cantidad [usuario]` | Borra hasta 100 mensajes |
| 🎉 Diversión | `/8ball pregunta` | Bola mágica |
| | `/dado [caras] [cantidad]` | Tira dados |
| | `/moneda` | Cara o cruz |
| | `/encuesta pregunta [opciones]` | Encuesta con reacciones (opciones separadas por `\|`) |

Además:
- **Bienvenidas**: mensaje con embed en el canal configurado cuando entra alguien.
- **Autorol**: asigna un rol automáticamente a los nuevos miembros.

Los comandos de moderación solo los ven quienes tienen el permiso correspondiente, y el bot respeta la jerarquía de roles.

## Instalación

### 1. Crear el bot en Discord
1. Entra en <https://discord.com/developers/applications> → **New Application**.
2. En **Bot**: pulsa **Reset Token** y copia el token. Activa **Server Members Intent**.
3. En **OAuth2 → URL Generator**: marca `bot` y `applications.commands`, y en permisos: *Kick Members, Ban Members, Moderate Members, Manage Messages, Manage Roles, Send Messages, Embed Links, Add Reactions, Read Message History*. Abre la URL generada para invitar al bot a tu servidor.
4. En Ajustes del servidor → Roles, coloca el rol del bot **por encima** de los roles que deba moderar o asignar.

### 2. Configurar y arrancar
Requiere Node.js 18 o superior.

```bash
npm install
cp .env.example .env   # y rellena los valores
npm run deploy         # registra los slash commands (repítelo al añadir o cambiar comandos)
npm start
```

Para copiar IDs activa el *Modo desarrollador* en Discord (Ajustes → Avanzado) y haz clic derecho → *Copiar ID*.

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DISCORD_TOKEN` | Sí | Token del bot |
| `CLIENT_ID` | Sí | Application ID |
| `GUILD_ID` | Recomendada | ID del servidor (los comandos aparecen al instante; sin ella se registran globalmente y tardan hasta 1 h) |
| `WELCOME_CHANNEL_ID` | No | Canal de bienvenidas |
| `AUTO_ROLE_ID` | No | Rol automático para nuevos miembros |

> ⚠️ Nunca subas el archivo `.env` ni compartas el token. Si se filtra, regenéralo en el portal.

## Añadir comandos

Crea un archivo en `src/commands/<categoría>/` (los que empiezan por `_` se ignoran):

```js
const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder().setName('hola').setDescription('Saluda'),
  async execute(interaction) {
    await interaction.reply(`¡Hola, ${interaction.user}!`);
  },
};
```

Después ejecuta `npm run deploy` y reinicia el bot.

## Estructura

```
src/
├── index.js             # Arranque del cliente
├── deploy-commands.js   # Registro de slash commands
├── loadCommands.js      # Carga automática de comandos
├── commands/
│   ├── utilidad/
│   ├── moderacion/
│   └── diversion/
└── events/              # ready, interactionCreate, guildMemberAdd
```
