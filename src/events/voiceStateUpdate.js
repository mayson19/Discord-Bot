const { Events } = require('discord.js');
const { onVoiceStateUpdate, onJoinElsewhere } = require('../voice');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    await onVoiceStateUpdate(oldState, newState);
    await onJoinElsewhere(oldState, newState);
  },
};
