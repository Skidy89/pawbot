import { socketManager } from "../../core";
import { defineCommand } from "../../core/commands";

export default defineCommand({
  name: "menu",
  description: "Show the command list",
  alias: ["help"],
  async handler({ sock, m, prefix }) {
    const rows = [...socketManager.commands]
      .filter(({ name, isOwnerOnly }) => name !== "menu" && !isOwnerOnly)
      .map(({ name, description }) => ({
        title: `${prefix}${name}`,
        description: description ?? "",
        id: `${prefix}${name}`,
      }));

    await sock.relayMessage(
      m.chat,
      {
        interactiveMessage: {
          body: { text: "*menu*" },
          nativeFlowMessage: {
            buttons: [
              {
                name: "single_select",
                buttonParamsJson: JSON.stringify({
                  title: "Menu",
                  sections: [{ title: "PawBot", rows }],
                }),
              },
            ],
            messageVersion: 1,
          },
        },
      },
      { shouldIncludeBizNodes: true },
    );
  },
});
