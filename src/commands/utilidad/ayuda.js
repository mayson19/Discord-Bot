const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

const CATEGORY_NAMES = { utilidad: '🛠️ Utilidad', moderacion: '🛡️ Moderación', diversion: '🎉 Diversión' };

module.exports = {
  data: new SlashCommandBuilder().setName('ayuda').setDescription('Lista todos los comandos del bot'),
  async execute(interaction, client) {
    const byCategory = {};
    for (const cmd of client.commands.values()) {
      (byCategory[cmd.category] ??= []).push(`\`/${cmd.data.name}\` — ${cmd.data.description}`);
    }
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('📖 Comandos disponibles')
      .addFields(
        Object.entries(byCategory).map(([cat, lines]) => ({ name: CATEGORY_NAMES[cat] ?? cat, value: lines.join('\n') })),
      );
    await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
