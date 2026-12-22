import { isPnJid } from "@skidy89/pawsocket";
import { attachEvent, Dispatcher } from "../core";
import qrc from "qrcode-terminal";

export default attachEvent("qr", async ({ sock }, qr) => {
  const id = String(sock.config.id ?? "");
  if (isPnJid(id)) {
    Dispatcher.emit("session.qr", { id, qr: String(qr), sock });
    return;
  }
  qrc.generate(qr, { small: true });
});
