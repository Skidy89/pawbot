import {
  areJidsSameUser,
  type IncomingMessage,
  proto,
} from "@skidy89/pawsocket";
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
type jsonText = {
  text?: unknown;
  caption?: unknown;
  contentText?: unknown;
  selectedButtonId?: unknown;
  selectedId?: unknown;
  singleSelectReply?: { selectedRowId?: unknown } | null;
  hydratedTemplate?: { hydratedContentText?: unknown } | null;
  nativeFlowResponseMessage?: { paramsJson?: unknown } | null;
};

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function copyStrings(list: readonly unknown[] | null | undefined): string[] {
  const out: string[] = [];
  if (!list) return out;
  for (let i = 0; i < list.length; i++) out.push(String(list[i]));
  return out;
}

function mimetype(msg: proto.Message[MessageType]): string | null {
  if (typeof msg !== "object" || msg === null) return null;
  return nonEmpty((msg as { mimetype?: unknown }).mimetype);
}

function mentionedJids(msg: proto.Message[MessageType]): string[] {
  if (typeof msg !== "object" || msg === null) return [];
  const { contextInfo } = msg as { contextInfo?: proto.ContextInfo | null };
  return copyStrings(contextInfo?.mentionedJid);
}

function parseFlowId(paramsJson: unknown): string | null {
  if (typeof paramsJson !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(paramsJson);
    if (typeof parsed !== "object" || parsed === null) return null;
    return nonEmpty((parsed as { id?: unknown }).id);
  } catch {
    return null;
  }
}

function extractText(message: proto.Message[MessageType]): string | null {
  if (typeof message === "string") return message;
  if (typeof message !== "object" || message === null) return null;
  const fields = message as jsonText;
  return (
    nonEmpty(fields.text) ??
    nonEmpty(fields.caption) ??
    nonEmpty(fields.contentText) ??
    nonEmpty(fields.selectedButtonId) ??
    nonEmpty(fields.selectedId) ??
    nonEmpty(fields.singleSelectReply?.selectedRowId) ??
    nonEmpty(fields.hydratedTemplate?.hydratedContentText) ??
    parseFlowId(fields.nativeFlowResponseMessage?.paramsJson)
  );
}
export function requestArgs(text: string | undefined): {
  args: string[];
  query: string | null;
} {
  if (!text) return { args: [], query: null };
  const spaceIndex = text.indexOf(" ");
  if (spaceIndex !== -1) {
    const trimmed = text.slice(spaceIndex + 1).trim();
    if (trimmed) return { args: trimmed.split(" "), query: trimmed };
  }
  return { args: [], query: null };
}
function extractQuotedMessage(
  message: proto.Message[MessageType],
  chat: string,
  selfJids: readonly (string | undefined)[],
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
  get key() {
    return this.raw.key;
  }
  get message() {
    return this.raw.message;
  }
  get quoted() {
    return extractQuotedMessage(
      this.raw.message?.[this.type],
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
  if (!type) return;
  const msg = content[type];
  if (!msg) return;
  const text = extractText(msg);
  if (!text) return;
  const key = message.key;
  const chat = String(key.remoteJid ?? "");
  const senderJid = String(key.senderAlt || key.senderJid || chat);
  const isGroup = chat.endsWith("@g.us");
  const { me } = sock.auth.creds;
  return new ParsedMessage(
    message,
    type,
    text,
    chat,
    mimetype(msg),
    mentionedJids(msg),
    isGroup,
    senderJid,
    [me?.id, me?.lid],
  );
};
