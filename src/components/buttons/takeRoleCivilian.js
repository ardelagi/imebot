// Tombol self-assign role Civilian (dipasang lewat pesan auto-spawn).

const ui     = require('../../utils/ui');
const config = require('../../config');

module.exports = {
  customId: 'take_role_civilian',

  async execute(client, interaction) {
    const roleId = config.roles?.civilian;
    const member = interaction.member;

    if (!roleId) return interaction.reply(ui.ephemeral('Role Civilian belum diset di `config.json`.'));

    if (member.roles.cache.has(roleId)) {
      return interaction.reply(ui.ephemeral('Kamu sudah memiliki role **Civilian**.'));
    }

    try {
      await member.roles.add(roleId, 'Self-assigned via button');
      await interaction.reply(ui.ephemeral('Role **Civilian** berhasil ditambahkan, selamat bermain di IME Roleplay!'));
    } catch (err) {
      console.error('[ROLE CIVILIAN] Failed to assign role:', err);
      await interaction.reply(ui.ephemeral('Gagal menambahkan role. Hubungi staff untuk bantuan.'));
    }
  },
};
