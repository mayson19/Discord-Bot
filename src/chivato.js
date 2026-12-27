// Chivato: publica cuando alguien se cambia la foto o el nombre (y cuando intenta quitarse el mote fijo).
const { ChannelType, PermissionFlagsBits, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const db = require('./db');

// --- Canal
async function ensureChivatoChannel(guild) {
  const { chivatoChannel } = db.getConfig(guild.id);
  let channel = guild.channels.cache.get(chivatoChannel)
    ?? guild.channels.cache.find((c) => c.type === ChannelType.GuildText && /chivato$/.test(c.name));
  if (!channel) {
    channel = await guild.channels.create({
      name: '🕵️-chivato',
      type: ChannelType.GuildText,
      topic: 'Aquí se publica quién se cambia la foto o el nombre.',
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory], deny: [PermissionFlagsBits.SendMessages] },
        { id: guild.members.me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles] },
      ],
      reason: 'Chivato del bot',
    });
  }
  if (channel.id !== chivatoChannel) db.setConfig(guild.id, { chivatoChannel: channel.id });
  return channel;
}

const channelOf = (guild) => {
  const c = db.getConfig(guild.id);
  return c.chivatoEnabled === false ? null : guild.channels.cache.get(c.chivatoChannel) ?? null;
};

// --- Imagen «antes → ahora»
async function loadImage(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const { loadImage: load } = require('@napi-rs/canvas');
    return await load(Buffer.from(await res.arrayBuffer()));
  } catch { return null; }
}

async function beforeAfter(oldUrl, newUrl) {
  const [before, after] = await Promise.all([loadImage(oldUrl), loadImage(newUrl)]);
  if (!after) return null;
  const { createCanvas } = require('@napi-rs/canvas');
  const S = 256; const P = 36; const W = before ? S * 2 + P * 4 + 60 - P : S + P * 2; const H = S + P * 2 + 40;
  const c = createCanvas(W, H); const g = c.getContext('2d');
  g.fillStyle = '#1e1f22'; g.fillRect(0, 0, W, H);
  const circle = (img, x) => {
    g.save(); g.beginPath(); g.arc(x + S / 2, P + S / 2, S / 2, 0, Math.PI * 2); g.clip();
    g.drawImage(img, x, P, S, S); g.restore();
  };
  g.fillStyle = '#b5bac1'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center';
  if (before) {
    circle(before, P);
    g.fillText('ANTES', P + S / 2, H - 22);
    g.fillStyle = '#f2b84b'; g.font = 'bold 56px sans-serif'; g.fillText('→', P * 2 + S + 30, P + S / 2 + 18);
    const x = P * 2 + S + 60;
    circle(after, x);
    g.fillStyle = '#f2b84b'; g.font = 'bold 24px sans-serif'; g.fillText('AHORA', x + S / 2, H - 22);
  } else {
    circle(after, P);
    g.fillStyle = '#f2b84b'; g.fillText('AHORA', P + S / 2, H - 22);
  }
  return c.toBuffer('image/png');
}

const avatarUrl = (thing) => thing?.displayAvatarURL?.({ size: 256, extension: 'png', forceStatic: true }) ?? null;

// --- Avisos
async function avatarChanged(guild, member, oldUrl, newUrl, where) {
  const channel = channelOf(guild);
  if (!channel) return false;
  const img = await beforeAfter(oldUrl, newUrl);
  const embed = new EmbedBuilder().setColor(0x5865f2)
    .setDescription(`📸 <@${member.id}> se ha cambiado la foto${where ? ` ${where}` : ''}.`)
    .setTimestamp();
  const files = [];
  if (img) { files.push(new AttachmentBuilder(img, { name: 'foto.png' })); embed.setImage('attachment://foto.png'); } else if (newUrl) embed.setImage(newUrl);
  await channel.send({ embeds: [embed], files, allowedMentions: { parse: [] } });
  return true;
}

async function nameChanged(guild, member, what, before, after) {
  const channel = channelOf(guild);
  if (!channel) return false;
  const text = after
    ? `✏️ <@${member.id}> se ha cambiado ${what}: **${before ?? '(nada)'}** → **${after}**`
    : `✏️ <@${member.id}> se ha quitado ${what} (era **${before}**)`;
  await channel.send({ embeds: [new EmbedBuilder().setColor(0xe8c66a).setDescription(text).setTimestamp()], allowedMentions: { parse: [] } });
  return true;
}

async function triedToDropMote(guild, member, mote, wanted) {
  const channel = channelOf(guild);
  if (!channel) return false;
  const text = wanted
    ? `🤡 <@${member.id}> ha intentado quitarse el mote **${mote}** para llamarse **${wanted}**. No cuela.`
    : `🤡 <@${member.id}> ha intentado quitarse el mote **${mote}**. No cuela.`;
  await channel.send({ embeds: [new EmbedBuilder().setColor(0xf87171).setDescription(text).setTimestamp()], allowedMentions: { parse: [] } });
  return true;
}

// --- Eventos
/** Cambios en el servidor: apodo y foto del servidor. */
async function onMemberUpdate(oldMember, newMember) {
  if (newMember.user.bot || oldMember.partial) return;
  const { guild } = newMember;
  const mote = require('./nicknames').lockedNick(guild.id, newMember.id);
  const { quiet } = require('./nicknames');
  if (oldMember.nickname !== newMember.nickname && quiet.delete(newMember.id)) {
    // Lo ha cambiado el bot al quitar un mote fijo: no se publica
  } else if (oldMember.nickname !== newMember.nickname) {
    if (mote) {
      // Con mote fijo: si se lo ha quitado, se le retrata; si es el bot poniéndoselo, no se dice nada
      if (newMember.nickname !== mote && oldMember.nickname === mote) await triedToDropMote(guild, newMember, mote, newMember.nickname);
    } else {
      await nameChanged(guild, newMember, 'el apodo del servidor', oldMember.nickname ?? newMember.user.globalName ?? newMember.user.username, newMember.nickname);
    }
  }
  if (oldMember.avatar !== newMember.avatar) {
    await avatarChanged(guild, newMember, avatarUrl(oldMember) , avatarUrl(newMember), 'del servidor');
  }
}

/** Cambios de la cuenta de Discord: foto, nombre visible y nombre de usuario. */
async function onUserUpdate(oldUser, newUser, guild) {
  if (newUser.bot || oldUser.partial) return;
  const member = guild.members.cache.get(newUser.id) ?? await guild.members.fetch(newUser.id).catch(() => null);
  if (!member) return;
  if (oldUser.avatar !== newUser.avatar && !member.avatar) {
    // Si tiene foto propia del servidor, la de Discord no se ve aquí: no se avisa
    await avatarChanged(guild, member, avatarUrl(oldUser), avatarUrl(newUser), '');
  }
  if (oldUser.globalName !== newUser.globalName && !member.nickname) {
    await nameChanged(guild, member, 'el nombre', oldUser.globalName ?? oldUser.username, newUser.globalName ?? newUser.username);
  }
  if (oldUser.username !== newUser.username) {
    await nameChanged(guild, member, 'el nombre de usuario', `@${oldUser.username}`, `@${newUser.username}`);
  }
}

module.exports = { ensureChivatoChannel, onMemberUpdate, onUserUpdate, beforeAfter };
