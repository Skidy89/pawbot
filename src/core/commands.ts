import { isNullish, type containsUrl } from "../utils";
import type { ParsedMessage } from "../pawsocket";
import type { client } from "./socket";
import type { chats, settings, users } from "../database";
import type { SupportedLangs } from "../lang";

export type CommandContext = {
  sock: client;
  m: ParsedMessage;
  user: users;
  config: settings;
  group: chats;
  language: SupportedLangs;
  prefix: string;
};

export interface Command {
  readonly type: "command";
  readonly name: string;
  readonly description: string | undefined;
  readonly alias: readonly string[];
  readonly needMentions: boolean;
  readonly manyMentions: number;
  readonly bypassPrimaryBotCheck: boolean;
  readonly isLimitedDownload: boolean;
  readonly isAdminOnly: boolean;
  readonly isOwnerOnly: boolean;
  readonly needBotAdmin: boolean;
  readonly isGroupOnly: boolean;
  readonly isPrivateOnly: boolean;
  /** Only a user with current socket can use this command, otherwise it will be ignored */
  readonly isForSocketOnly: boolean;
  readonly requiresDomain: {
    domain: Parameters<typeof containsUrl>[1];
    example: string;
  };
  readonly needsQuoted: boolean;
  handler(ctx: CommandContext): unknown;
}

export type defCommand = Pick<Command, "name" | "handler"> &
  Partial<Omit<Command, "type" | "name" | "handler">>;

function copyAliases(list: readonly string[] | undefined): string[] {
  const out: string[] = [];
  if (!list) {
    return out;
  }
  for (let i = 0; i < list.length; i++) {
    out.push(String(list[i]));
  }
  return out;
}

export const defineCommand = (def: defCommand): Command => {
  const domain = def.requiresDomain;
  return {
    type: "command",
    name: String(def.name),
    description: isNullish(def.description)
      ? undefined
      : String(def.description),
    alias: copyAliases(def.alias),
    needMentions: def.needMentions === true,
    manyMentions: Number(def.manyMentions) || 0,
    bypassPrimaryBotCheck: def.bypassPrimaryBotCheck === true,
    isLimitedDownload: def.isLimitedDownload === true,
    isAdminOnly: def.isAdminOnly === true,
    isOwnerOnly: def.isOwnerOnly === true,
    needBotAdmin: def.needBotAdmin === true,
    isGroupOnly: def.isGroupOnly === true,
    isPrivateOnly: def.isPrivateOnly === true,
    isForSocketOnly: def.isForSocketOnly === true,
    needsQuoted: def.needsQuoted === true,
    requiresDomain: {
      domain: isNullish(domain?.domain) ? "" : String(domain.domain),
      example: isNullish(domain?.example) ? "" : String(domain.example),
    },
    handler: def.handler,
  };
};
