import { type IncomingMessage, Socket, proto } from "@skidy89/pawsocket";
import type { client } from "../core";

export interface QuotedMessage extends proto.ContextInfo {
  id: string;
  chat: string;
  sender: string;
  type: MessageType;
  msg: proto.Message[MessageType];
  ext: string | null;
  key: proto.MessageKey;
  message: proto.Message;
  text: string | null;
}
type MessageType = keyof proto.Message;
export function getContentType(
  content: proto.Message | null | undefined,
): MessageType | undefined {
  if (!content) return undefined;

  const keys = Object.keys(content) as MessageType[];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    if (key === "senderKeyDistributionMessage") continue;
    if (key === "conversation" || key.includes("Message")) return key;
  }

  return undefined;
}
function extractText(message: proto.Message[MessageType]): string | null {
  if (typeof message === "string") return message;
  if (typeof message !== "object") return null;
  if (message === null) return null;
  if ("text" in message && message.text) return message.text;
  if ("caption" in message && message.caption) return message.caption;
  if ("contentText" in message && message.contentText)
    return message.contentText;
  if ("selectedButtonId" in message && message.selectedButtonId)
    return message.selectedButtonId;
  if ("selectedId" in message && message.selectedId) return message.selectedId;
  if (
    "singleSelectReply" in message &&
    message.singleSelectReply?.selectedRowId
  )
    return message.singleSelectReply.selectedRowId;
  if (
    "hydratedTemplate" in message &&
    message.hydratedTemplate?.hydratedContentText
  ) {
    return message.hydratedTemplate.hydratedContentText;
  }
  if ("nativeFlowResponseMessage" in message) {
    const paramsJson = message.nativeFlowResponseMessage?.paramsJson;
    if (typeof paramsJson !== "string") return null;
    try {
      const parsed: unknown = JSON.parse(paramsJson);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "id" in parsed &&
        typeof parsed.id === "string"
      ) {
        return parsed.id || null;
      }
      return null;
    } catch {
      return null;
    }
  }
  return null;
}

function extractQuotedMessage(
  message: proto.Message[MessageType],
  chat: string,
  selfJid?: string,
): QuotedMessage | undefined {
  if (!message || typeof message !== "object") return undefined;
  if (!("contextInfo" in message)) return undefined;
  const contextInfo = (message as { contextInfo?: proto.ContextInfo })
    .contextInfo;
  const quoted = contextInfo?.quotedMessage;
  if (!contextInfo || !quoted) return undefined;

  const type = getContentType(quoted);
  if (!type) return undefined;
  const msg = quoted[type];
  if (msg === undefined || msg === null) return undefined;

  const id = contextInfo.stanzaId ?? "";
  const quotedChat = contextInfo.remoteJid || chat;
  const sender = contextInfo.participant || quotedChat;
  const ext =
    (typeof msg === "object" &&
      "mimetype" in msg &&
      (msg as { mimetype?: string }).mimetype) ||
    null;

  const key: proto.MessageKey = {
    remoteJid: quotedChat,
    fromMe: !!selfJid && sender === selfJid,
    id,
    participant: contextInfo.participant,
  };

  return {
    stanzaId: contextInfo.stanzaId,
    participant: contextInfo.participant,
    remoteJid: contextInfo.remoteJid,
    quotedMessage: quoted,
    mentionedJid: contextInfo.mentionedJid,
    isForwarded: contextInfo.isForwarded,
    forwardingScore: contextInfo.forwardingScore,
    expiration: contextInfo.expiration,
    id,
    chat: quotedChat,
    sender,
    type,
    msg,
    ext,
    key,
    message: quoted,
    text: extractText(msg),
  };
}
export class ParsedMessage {
  type: MessageType;
  text: string | undefined;
  chat: string;
  ext: string | null;
  mentionedJids?: string[];
  isGroup?: boolean;
  quotedMessage: QuotedMessage | undefined;
  senderJid: string | undefined;
  constructor(
    readonly raw: IncomingMessage,
    {
      type,
      text,
      chat,
      ext,
      mentionedJids,
      isGroup,
      senderJid,
    }: {
      type: MessageType;
      text: string | undefined;
      chat: string;
      ext: string | null;
      mentionedJids?: string[];
      isGroup?: boolean;
      senderJid?: string;
    },
  ) {
    this.type = type;
    this.text = text;
    this.chat = chat;
    this.ext = ext;
    this.mentionedJids = mentionedJids;
    this.isGroup = isGroup;
    this.senderJid = senderJid;
  }
  get key() {
    return this.raw.key;
  }
  get message() {
    return this.raw.message;
  }
  get quoted() {
    return extractQuotedMessage(
      this.raw.message,
      this.chat,
      this.raw.key.senderJid ||
        this.raw.key.senderAlt ||
        this.raw.key.remoteJid,
    );
  }
}

// parses a message for incoming Messages
export const msmsg: (
  message: IncomingMessage,
  sock: client,
) => ParsedMessage | undefined = (message) => {
  const content = message.message;
  const type = getContentType(content);
  if (!type) return;
  const msg = content[type];
  if (!msg) return;
  const text = extractText(msg);
  const ext =
    (typeof msg !== "string" &&
      "mimetype" in msg &&
      (msg as { mimetype?: string }).mimetype) ||
    null;
  if (!text) return;
  // sender alt is pretty much the jid, senderJid is lid
  const senderJid =
    message.key.senderAlt || message.key.senderJid || message.key.remoteJid;
  const isGroup = senderJid?.endsWith("@g.us");
  const mentionedJids =
    message.message?.extendedTextMessage?.contextInfo?.mentionedJid;
  return new ParsedMessage(message, {
    type,
    text,
    chat: message.key.remoteJid,
    ext,
    mentionedJids,
    isGroup,
    senderJid,
  });
};
