import type { Socket } from "@skidy89/pawsocket";
import type { containsUrl } from "../utils";
import type { ParsedMessage } from "../pawsocket";

export type CommandContext = {
  sock: Socket;
  m: ParsedMessage;
  user: string;
  config: unknown;
  group: string;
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
  handler(ctx: CommandContext): unknown;
}

export type defCommand = Pick<Command, "name" | "handler"> &
  Partial<Omit<Command, "type" | "name" | "handler">>;

export const defineCommand = (def: defCommand): Command => ({
    type: "command",
    name: def.name || "",
    description: def.description || undefined,
    alias: def.alias || [],
    needMentions: def.needMentions || false,
    manyMentions: def.manyMentions || 0,
    bypassPrimaryBotCheck: def.bypassPrimaryBotCheck || false,
    isLimitedDownload: def.isLimitedDownload || false,
    isAdminOnly: def.isAdminOnly || false,
    isOwnerOnly: def.isOwnerOnly || false,
    needBotAdmin: def.needBotAdmin || false,
    isGroupOnly: def.isGroupOnly || false,
    isPrivateOnly: def.isPrivateOnly || false,
    isForSocketOnly: def.isForSocketOnly || false,
    requiresDomain: {
        domain: def.requiresDomain?.domain || "",
        example: def.requiresDomain?.example || "",
    },
    handler: def.handler,
});
