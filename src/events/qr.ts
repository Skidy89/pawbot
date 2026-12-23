import { attachEvent, Dispatcher, isSubbotId } from "../core";
import qrc from "qrcode-terminal";

export default attachEvent("qr", async ({ sock }, qr) => {
  const id = String(sock.config.id ?? "");
  if (isSubbotId(id)) {
    Dispatcher.emit("session.qr", { id, qr: String(qr), sock });
    return;
  }
  qrc.generate(qr, { small: true });
});
