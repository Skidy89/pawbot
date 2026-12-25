import { defineCommand } from "../../core/commands";

export default defineCommand({
  name: "hidetag",
  description: "Resend the quoted message mentioning everyone in the group",
  isGroupOnly: true,
  needsQuoted: true,
  isAdminOnly: true,
  async handler({ sock, m }) {
    const { quoted } = m;
    if (!quoted) {
      return;
    }
    const { participants } = await sock.groups.get(m.chat);
    await sock.resendMessage(m.chat, quoted.message, {
      mentions: participants.map((p) => p.jid),
    });
  },
});
