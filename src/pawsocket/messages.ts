import type { MessageKey, proto } from "@skidy89/pawsocket";
import { areJidsSameUser, type IncomingMessage } from "@skidy89/pawsocket";
import type { client } from "../core";
import { isNullish } from "../utils";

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

function keysOf<T extends object>(value: T): Extract<keyof T, string>[] {
  const keys: Extract<keyof T, string>[] = [];
  for (const key in value) {
    if (Object.hasOwn(value, key)) {
      keys.push(key);
    }
  }
  return keys;
}

export function getContentType(
  content: proto.Message | null | undefined,
): MessageType | undefined {
  if (!content) {
    return undefined;
  }

  for (const key of keysOf(content)) {
    if (key === "senderKeyDistributionMessage") {
      continue;
    }
    if (key === "conversation" || key.includes("Message")) {
      return key;
    }
  }

  return undefined;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function copyStrings(list: readonly unknown[] | null | undefined): string[] {
  const out: string[] = [];
  if (!list) {
    return out;
  }
  for (let i = 0; i < list.length; i++) {
    out.push(String(list[i]));
  }
  return out;
}

function mimetype(msg: proto.Message[MessageType]): string | null {
  if (typeof msg !== "object") {
    return null;
  }
  if (!("mimetype" in msg)) {
    return null;
  }
  return nonEmpty(msg.mimetype);
}

function mentionedJid(msg: proto.Message[MessageType]): string[] {
  if (typeof msg !== "object") {
    return [];
  }
  if (!("contextInfo" in msg)) {
    return [];
  }
  const { contextInfo } = msg;
  if (isNullish(contextInfo)) {
    return [];
  }
  if (!("mentionedJid" in contextInfo)) {
    return [];
  }
  return copyStrings(contextInfo.mentionedJid);
}

function parseFlowId(paramsJson: unknown): string | null {
  if (typeof paramsJson !== "string") {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(paramsJson);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    return nonEmpty((parsed as { id?: unknown }).id);
  } catch {
    return null;
  }
}

function extractText(message: proto.Message[MessageType]): string | null {
  if (typeof message === "string") {
    return message;
  }
  return (
    nonEmpty(field(message, "text")) ??
    nonEmpty(field(message, "caption")) ??
    nonEmpty(field(message, "contentText")) ??
    nonEmpty(field(message, "selectedButtonId")) ??
    nonEmpty(field(message, "selectedId")) ??
    nonEmpty(field(field(message, "singleSelectReply"), "selectedRowId")) ??
    nonEmpty(
      field(field(message, "hydratedTemplate"), "hydratedContentText"),
    ) ??
    parseFlowId(
      field(field(message, "nativeFlowResponseMessage"), "paramsJson"),
    )
  );
}
export function requestArgs(text: string | undefined): {
  args: string[];
  query: string | null;
} {
  if (text === undefined) {
    return { args: [], query: null };
  }
  const spaceIndex = text.indexOf(" ");
  if (spaceIndex !== -1) {
    const trimmed = text.slice(spaceIndex + 1).trim();
    if (trimmed) {
      return { args: trimmed.split(" "), query: trimmed };
    }
  }
  return { args: [], query: null };
}
function extractQuotedMessage(
  message: proto.Message[MessageType],
  chat: string,
  selfJids: readonly (string | undefined)[],
): QuotedMessage | undefined {
  if (isNullish(message) || typeof message !== "object") {
    return undefined;
  }
  if (!("contextInfo" in message)) {
    return undefined;
  }
  const contextInfo = message.contextInfo;
  const quoted = contextInfo?.quotedMessage;
  if (isNullish(contextInfo) || isNullish(quoted)) {
    return undefined;
  }

  const type = getContentType(quoted);
  if (!type) {
    return undefined;
  }
  const msg = quoted[type];
  const id = contextInfo.stanzaId ?? "";
  const quotedChat = contextInfo.remoteJid ?? chat;
  const sender = contextInfo.participant ?? quotedChat;
  const ext = mimetype(msg);

  const key: proto.MessageKey = {
    remoteJid: quotedChat,
    fromMe: selfJids.some((jid) => areJidsSameUser(sender, jid)),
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
  readonly type: MessageType;
  readonly text: string;
  readonly chat: string;
  readonly ext: string | null;
  readonly mentionedJids: string[];
  readonly isGroup: boolean;
  readonly senderJid: string;
  constructor(
    readonly raw: IncomingMessage,
    type: MessageType,
    text: string,
    chat: string,
    ext: string | null,
    mentionedJids: string[],
    isGroup: boolean,
    senderJid: string,
    private readonly selfJids: readonly (string | undefined)[],
  ) {
    this.type = type;
    this.text = text;
    this.chat = chat;
    this.ext = ext;
    this.mentionedJids = mentionedJids;
    this.isGroup = isGroup;
    this.senderJid = senderJid;
  }
  get key(): MessageKey {
    return this.raw.key;
  }
  get message(): proto.Message {
    return this.raw.message;
  }
  get quoted(): QuotedMessage | undefined {
    return extractQuotedMessage(
      this.raw.message[this.type],
      this.chat,
      this.selfJids,
    );
  }
}

export const msmsg: (
  message: IncomingMessage,
  sock: client,
) => ParsedMessage | undefined = (message, sock) => {
  const content = message.message;
  const type = getContentType(content);
  if (!type) {
    return undefined;
  }
  const msg = content[type];
  const text = extractText(msg);
  if (text === null) {
    return undefined;
  }
  const key = message.key;
  const chat = key.remoteJid;
  const senderJid = key.senderAlt ?? key.senderJid;
  const isGroup = chat.endsWith("@g.us");
  const { me } = sock.auth.creds;
  return new ParsedMessage(
    message,
    type,
    text,
    chat,
    mimetype(msg),
    mentionedJid(msg),
    isGroup,
    senderJid,
    [me?.id, me?.lid],
  );
};
