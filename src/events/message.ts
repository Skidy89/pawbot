import { attachEvent } from "../core";
import { FromDatabase } from "../database";
import { logger } from "../logger";
import { msmsg } from "../pawsocket";
const prefix_charcodes = new Set([36]); // $
export default attachEvent("message", async ({ sock, commands }, message) => {
  const m = msmsg(message, sock);
  if (!m) {
    return;
  }
  const text = m.text;
  if (text.length === 0 || !text) {
    return;
  }
  const chat = m.chat;
  const user = m.senderJid;
  logger.log(`Received message from ${chat} of ${user}: ${text}`);
  if (!prefix_charcodes.has(text.charCodeAt(0))) {
    return;
  }
  const { users, chats, settings } = FromDatabase({
    jid: user,
    pn: m.senderPn,
    chat: m.chatId,
    chatJid: chat,
    socketJid: sock.jid(),
  });
  const prefix = text[0];
  const commandName = text.slice(1).trim().split(/\s+/, 1)[0]?.toLowerCase();
  if (!users.language && commandName !== "setlang") {
    const txt = `it looks like its your first time using me!\nPlease set your language below`;
    await sock.sendMessage(
      chat,
      {
        text: txt,
        interactive: {
          nativeFlowMessage: {
            buttons: [
              {
                name: "quick_reply",
                params: { display_text: "English", id: "$setlang en" },
              },
              {
                name: "quick_reply",
                params: { display_text: "Español", id: "$setlang es" },
              },
            ],
          },
        },
      },
      { quoted: m },
    );
    return;
  }
  const language = users.language ?? "en";
  await commands.dispatch(text, {
    sock,
    m,
    user: users,
    language,
    config: settings,
    group: chats,
    prefix: prefix ?? "$",
  });
});
