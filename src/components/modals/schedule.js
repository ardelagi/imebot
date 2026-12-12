// Submit modal jadwal announcement (tambah / toggle / hapus).

const { MessageFlags } = require('discord.js');
const {
  addSchedule, setScheduleActive, deleteSchedule, getSchedule,
} = require('../../features/announcement/repo');

const pad = (n) => String(n).padStart(2, '0');

/** Ambil jadwal milik guild ini dari field `schedule_id`, atau balas error. */
async function findSchedule(interaction) {
  const id = parseInt(interaction.fields.getTextInputValue('schedule_id'));
  if (isNaN(id)) {
    await interaction.editReply({ content: '❌ ID tidak valid.' });
    return null;
  }
  const schedule = getSchedule(id);
  if (!schedule || schedule.guild_id !== interaction.guildId) {
    await interaction.editReply({ content: `❌ Jadwal **#${id}** tidak ditemukan.` });
    return null;
  }
  return schedule;
}

const HANDLERS = {
  async modal_schedule_add(interaction) {
    const field    = (id) => interaction.fields.getTextInputValue(id).trim();
    const type     = field('schedule_type').toLowerCase();
    const hour     = parseInt(field('schedule_hour'));
    const minute   = parseInt(field('schedule_minute'));
    const label    = field('schedule_label');
    const estimasi = field('schedule_estimasi');

    if (!['maintenance', 'restart'].includes(type)) {
      return interaction.editReply({ content: '❌ Type harus `maintenance` atau `restart`.' });
    }
    if (isNaN(hour) || hour < 0 || hour > 23) {
      return interaction.editReply({ content: '❌ Jam harus angka 0–23.' });
    }
    if (isNaN(minute) || minute < 0 || minute > 59) {
      return interaction.editReply({ content: '❌ Menit harus angka 0–59.' });
    }

    const newId = addSchedule(interaction.guildId, type, hour, minute, label, estimasi);
    console.log(`[PANEL] Jadwal #${newId} ditambahkan oleh ${interaction.user.tag}: ${type} ${hour}:${minute}`);

    return interaction.editReply({
      content:
        `✅ Jadwal **#${newId}** ditambahkan!\n` +
        `- Type: \`${type}\`\n` +
        `- Waktu: \`${pad(hour)}:${pad(minute)} WIB\`\n` +
        `- Label: \`${label}\`\n` +
        `- Estimasi: \`${estimasi}\`\n` +
        `-# Announcement akan dikirim otomatis 15 menit sebelum waktu tersebut.`,
    });
  },

  async modal_schedule_toggle(interaction) {
    const schedule = await findSchedule(interaction);
    if (!schedule) return;

    const activate = schedule.active !== 1;
    setScheduleActive(schedule.id, activate);
    console.log(`[PANEL] Jadwal #${schedule.id} di-${activate ? 'enable' : 'disable'} oleh ${interaction.user.tag}`);

    return interaction.editReply({
      content:
        `${activate ? '🟢 **Diaktifkan**' : '🔴 **Dinonaktifkan**'} — Jadwal **#${schedule.id}** (\`${schedule.type}\` ${schedule.label})\n` +
        (activate
          ? '-# Jadwal ini akan mengirim announcement otomatis kembali.'
          : '-# Jadwal ini tidak akan mengirim announcement sampai diaktifkan kembali.'),
    });
  },

  async modal_schedule_delete(interaction) {
    const schedule = await findSchedule(interaction);
    if (!schedule) return;

    deleteSchedule(schedule.id);
    console.log(`[PANEL] Jadwal #${schedule.id} dihapus oleh ${interaction.user.tag}`);

    return interaction.editReply({
      content: `🗑️ Jadwal **#${schedule.id}** (\`${schedule.type}\` ${schedule.label}) berhasil dihapus.`,
    });
  },
};

module.exports = {
  customId: Object.keys(HANDLERS),

  async execute(client, interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    return HANDLERS[interaction.customId](interaction);
  },
};
