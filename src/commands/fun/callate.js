// /callate @usuario: le mueve a la llamada "CALLATE PESAO" (categoría "six seven"), el bot entra,
// le dice "¡cállate, pesao!", sale, vuelve a donde estaba y se borran la llamada y la categoría.
const path = require('node:path');
const fs = require('node:fs');
const { SlashCommandBuilder, InteractionContextType, ChannelType, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const { isCrown, isJefe } = require('../../permissions');
const { log } = require('../../log');

const AUDIO = path.join(__dirname, '../../../assets/callate.ogg');
const CATEGORY = 'six seven';
const CHANNEL = 'CALLATE PESAO';
const busy = new Set(); // el bot solo puede estar en una llamada por servidor a la vez

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** El bot entra en la llamada, dice el audio y sale. (Se puede sustituir en las pruebas.) */
const voiceIO = {
  async playClip(channel) {
    const {
      joinVoiceChannel, createAudioPlayer, createAudioResource, StreamType, AudioPlayerStatus, entersState, VoiceConnectionStatus,
    } = require('@discordjs/voice');
    const connection = joinVoiceChannel({ channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator, selfDeaf: false });
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      await wait(600); // un momento para que se oiga entero
      const player = createAudioPlayer();
      connection.subscribe(player);
      player.play(createAudioResource(fs.createReadStream(AUDIO), { inputType: StreamType.OggOpus }));
      await entersState(player, AudioPlayerStatus.Playing, 5_000);
      await entersState(player, AudioPlayerStatus.Idle, 20_000);
      await wait(400);
    } finally {
      connection.destroy();
    }
  },
};

async function getCategory(guild) {
  return guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name.toLowerCase() === CATEGORY)
    ?? guild.channels.create({ name: CATEGORY, type: ChannelType.GuildCategory, reason: '/callate' });
}

module.exports = {
  voiceIO,
  data: new SlashCommandBuilder()
    .setName('callate')
    .setDescription('Manda a callar a alguien: el bot se lo dice en una llamada a solas')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => o.setName('usuario').setDescription('A quién mandar a callar').setRequired(true)),

  async execute(interaction) {
    const { guild } = interaction;
    const error = (msg) => interaction.reply({ content: `❌ ${msg}`, flags: MessageFlags.Ephemeral });
    if (!isCrown(interaction.member, guild.id) && !isJefe(interaction.member, guild.id)) return error('Solo la **👑 corona** y los **Jefes** pueden mandar a callar.');
    const target = interaction.options.getMember('usuario');
    if (!target) return error('Esa persona no está en el servidor.');
    if (target.user.bot) return error('A los bots no se les manda a callar.');
    const origin = target.voice?.channel;
    if (!origin) return error(`${target} no está en ninguna llamada.`);
    if (busy.has(guild.id)) return error('Ya estoy mandando a callar a alguien, espera unos segundos.');

    busy.add(guild.id);
    await interaction.deferReply();
    let channel;
    try {
      const category = await getCategory(guild);
      channel = await guild.channels.create({
        name: CHANNEL, type: ChannelType.GuildVoice, parent: category.id, reason: `/callate por ${interaction.user.tag}`,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [P.Connect] }, // nadie más puede entrar
          { id: guild.members.me.id, allow: [P.ViewChannel, P.Connect, P.Speak, P.MoveMembers] },
        ],
      });
      await target.voice.setChannel(channel, `/callate por ${interaction.user.tag}`);
      await interaction.editReply(`🤫 ${target}, ven un momento…`);

      let spoke = true;
      await voiceIO.playClip(channel).catch((e) => { spoke = false; console.error('[callate] No pude hablar en la llamada:', e.message); });

      // De vuelta a donde estaba (si sigue en la llamada del castigo y su llamada existe)
      const fresh = await guild.members.fetch(target.id).catch(() => null);
      if (fresh?.voice?.channelId === channel.id) {
        const back = guild.channels.cache.get(origin.id);
        if (back) await fresh.voice.setChannel(back, 'Fin de /callate').catch(() => {});
        else await fresh.voice.setChannel(null).catch(() => {});
      }
      await interaction.editReply(spoke
        ? `🤫 ${target} ha sido mandado a callar. **¡Cállate, pesao!**`
        : `🤫 ${target} ha estado a solas en **${CHANNEL}**, pero no he podido hablar (¿tengo permiso para hablar en llamadas?).`);
      log(guild, { title: '🤫 /callate', text: `${target}`, user: interaction.member, type: 'info' });
    } catch (err) {
      console.error('[callate]', err.message);
      await interaction.editReply('❌ No he podido. Necesito **Gestionar canales** y **Mover miembros**.').catch(() => {});
      // Si llegó a moverse, se le devuelve
      const fresh = channel && await guild.members.fetch(target.id).catch(() => null);
      if (fresh?.voice?.channelId === channel?.id && guild.channels.cache.get(origin.id)) await fresh.voice.setChannel(origin).catch(() => {});
    } finally {
      if (channel) {
        const categoryId = channel.parentId;
        await channel.delete('Fin de /callate').catch(() => {});
        // La categoría "six seven" también se borra si se ha quedado vacía
        const category = guild.channels.cache.get(categoryId);
        const empty = category && !guild.channels.cache.some((c) => c.parentId === categoryId);
        if (empty) await category.delete('Fin de /callate').catch(() => {});
      }
      busy.delete(guild.id);
    }
  },
};
