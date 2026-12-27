const { Events } = require('discord.js');
const { onVoiceStateUpdate, onJoinElsewhere } = require('../voice');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    await onVoiceStateUpdate(oldState, newState);
    await onJoinElsewhere(oldState, newState);
    // Castigo: si un castigado se mete en otra call, vuelve al castigo
    await require('../punish').onVoice(oldState, newState).catch((e) => console.error('[castigo]', e.message));
    // Call privada (/admins quitar): si entra alguien que no puede, fuera
    await require('../exAdmins').onVoice(oldState, newState).catch((e) => console.error('[admins]', e.message));
  },
};
