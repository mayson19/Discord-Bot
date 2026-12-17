const { build, run } = require('./_mute');

module.exports = {
  data: build(false),
  execute: (interaction) => run(interaction, false),
};
