import { defineCommand } from "../../core/commands";
import { CharacterAIManager } from "../../utils";

export default defineCommand({
  name: "chat",
  description: "Chat with the bot",
  needsQuery: { example: "Hello!" },
  async handler({ sock, m, query }) {
    try {
      const char =
        await CharacterAIManager.getInstance().instanceCharacterAI.fetchCharacter(
          "87S-2C7mE7qG4A_jOXQmnIEGkHZSn2Nal46sggPcY6w",
        );
      const dm = await char.DM();
      const response = await dm?.sendMessage(query);
      if (!response) {
        throw new Error("No response from CharacterAI");
      }
      await sock.sendText(m.chat, response, { quoted: m });
    } catch (error) {
      await sock.sendText(m.chat, `Error: ${String(error)}`, { quoted: m });
    }
  },
});
