import { isPnJid } from "@skidy89/pawsocket";
import { attachEvent, Dispatcher } from "../core";
import qrc from "qrcode-terminal";

export default attachEvent("qr", async ({ sock }, qr) => {
  if (isPnJid(sock.config.id)) {
    Dispatcher.emit("session.qr", {
      id: sock.config.id!,
      qr,
      sock,
    });
    return;
  }
  qrc.generate(qr, { small: true });
});
