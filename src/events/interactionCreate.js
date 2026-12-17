const { Events, MessageFlags } = require('discord.js');

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    let command;
    let run;

    if (interaction.isChatInputCommand()) {
      command = client.commands.get(interaction.commandName);
      run = () => command.execute(interaction, client);
    } else if (interaction.isButton() || interaction.isModalSubmit() || interaction.isAnySelectMenu()) {
      // Los customId tienen la forma "comando:acción:dato", p. ej. "game:resultado:12"
      const [name, ...args] = interaction.customId.split(':');
      command = client.commands.get(name);
      const handler = interaction.isButton() ? command?.handleButton
        : interaction.isModalSubmit() ? command?.handleModal
        : command?.handleSelect;
      if (!handler) return;
      run = () => handler(interaction, args, client);
    }
    if (!command || !run) return;

    try {
      await run();
    } catch (err) {
      console.error(`Error en ${interaction.commandName ?? interaction.customId}:`, err);
      const reply = { content: '❌ Ha ocurrido un error.', flags: MessageFlags.Ephemeral };
      if (interaction.replied || interaction.deferred) await interaction.followUp(reply).catch(() => {});
      else await interaction.reply(reply).catch(() => {});
    }
  },
};
