import { defineCommand } from "../../core/commands";

export default defineCommand({
  name: "demote",
  description: "demote a user from admin in a group",
  isGroupOnly: true,
  isAdminOnly: true,
  needBotAdmin: true,
  async handler({ sock, m, user }) {
    try {
      await sock.groups.groupParticipantsUpdate({
        group: m.chat,
        participants: [m.senderJid],
        action: "demote",
      });
      await sock.sendTextWithLang(m.chat, {
        language: user.language!,
        key: "SUCCESS",
        opts: { quoted: m },
      });
    } catch (error) {
      await sock.sendTextWithLang(m.chat, {
        language: user.language!,
        key: "ERR",
        args: { error: error as string },
        opts: { quoted: m },
      });
    }
  },
});
