const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

const EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('encuesta')
    .setDescription('Crea una encuesta con reacciones')
    .addStringOption((o) => o.setName('pregunta').setDescription('La pregunta').setRequired(true).setMaxLength(250))
    .addStringOption((o) =>
      o.setName('opciones').setDescription('Opciones separadas por | (ej: Pizza | Tacos). Vacío = Sí/No'),
    ),
  async execute(interaction) {
    const question = interaction.options.getString('pregunta');
    const raw = interaction.options.getString('opciones');
    const options = raw ? raw.split('|').map((s) => s.trim()).filter(Boolean) : [];

    if (options.length === 1 || options.length > EMOJIS.length) {
      return interaction.reply({ content: `❌ Pon entre 2 y ${EMOJIS.length} opciones.`, flags: MessageFlags.Ephemeral });
    }

    const reactions = options.length ? EMOJIS.slice(0, options.length) : ['👍', '👎'];
    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle(`📊 ${question}`)
      .setDescription(options.length ? options.map((o, i) => `${EMOJIS[i]} ${o}`).join('\n') : '👍 Sí\n👎 No')
      .setFooter({ text: `Encuesta de ${interaction.user.username}` });

    const { resource } = await interaction.reply({ embeds: [embed], withResponse: true });
    for (const r of reactions) await resource.message.react(r);
  },
};
