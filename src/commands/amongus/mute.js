const { build, run, handleAllButton } = require('./_mute');

module.exports = {
  data: build(true),
  execute: (interaction) => run(interaction, true),
  handleButton: (interaction, [, state]) => handleAllButton(interaction, state === 'on'),
};
