import { defineCommand } from "../../core/commands";

export default defineCommand({
  name: "promote",
  description: "promote a user to admin in a group",
  isGroupOnly: true,
  isAdminOnly: true,
  needBotAdmin: true,
  async handler({ sock, m, user }) {
    try {
      await sock.groups.groupParticipantsUpdate({
        group: m.chat,
        participants: [m.senderJid],
        action: "promote",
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
