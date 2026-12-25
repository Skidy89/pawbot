import { defineCommand } from "../../core/commands";

export default defineCommand({
  name: "demote",
  description: "demote a user from admin in a group",
  isGroupOnly: true,
  isAdminOnly: true,
  needBotAdmin: true,
  needMentions: true,
  async handler({ sock, m, language, mentionedJids }) {
    try {
      const results = await sock.groups.groupParticipantsUpdate({
        group: m.chat,
        participants: mentionedJids,
        action: "demote",
      });
      const failed = results.filter(({ status }) => status === "error");
      if (failed.length > 0) {
        throw new Error(
          `could not demote ${failed.map(({ jid }) => `@${jid.split("@")[0]}`).join(", ")}`,
        );
      }
      await sock.sendTextWithLang(m.chat, {
        language: language,
        key: "SUCCESS",
        opts: { quoted: m },
      });
    } catch (error) {
      await sock.sendTextWithLang(m.chat, {
        language: language,
        key: "ERR",
        args: { error: String(error) },
        opts: { quoted: m },
      });
    }
  },
});
