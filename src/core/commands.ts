import { isNullish } from "../utils";
import type { ParsedMessage, QuotedMessage } from "../pawsocket";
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

export type ResolvedContext = CommandContext & {
  mentionedJids: string[];
  quoted: QuotedMessage | undefined;
  query: string | undefined;
  url: string | undefined;
};

type DomainRule = { domain: string; example: string };
type QueryRule = { example: string };

type AtLeast<N extends number, T extends string[] = []> = number extends N
  ? string[]
  : T["length"] extends N
    ? [...T, ...string[]]
    : AtLeast<N, [...T, string]>;

type RuleContext<
  Mentions extends boolean,
  Many extends number,
  Quoted extends boolean,
  Query extends QueryRule | undefined,
  Domain extends DomainRule | undefined,
> = CommandContext &
  ([Many] extends [0]
    ? [Mentions] extends [true]
      ? { mentionedJids: AtLeast<1> }
      : unknown
    : { mentionedJids: AtLeast<Many> }) &
  ([Quoted] extends [true] ? { quoted: QuotedMessage } : unknown) &
  ([Query] extends [QueryRule] ? { query: string } : unknown) &
  ([Domain] extends [DomainRule] ? { url: string } : unknown);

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
  readonly requiresDomain: DomainRule;
  readonly needsQuery: QueryRule | undefined;
  readonly needsQuoted: boolean;
  handler(ctx: ResolvedContext): unknown;
}

type Rules =
  | "needMentions"
  | "manyMentions"
  | "needsQuoted"
  | "needsQuery"
  | "requiresDomain";

export type defCommand<
  Mentions extends boolean,
  Many extends number,
  Quoted extends boolean,
  Query extends QueryRule | undefined,
  Domain extends DomainRule | undefined,
> = Pick<Command, "name"> &
  Partial<Omit<Command, "type" | "name" | "handler" | Rules>> & {
    needMentions?: Mentions;
    manyMentions?: Many;
    needsQuoted?: Quoted;
    needsQuery?: Query;
    requiresDomain?: Domain;
    handler(ctx: RuleContext<Mentions, Many, Quoted, Query, Domain>): unknown;
  };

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

export function defineCommand<
  Mentions extends boolean = false,
  Many extends number = 0,
  Quoted extends boolean = false,
  Query extends QueryRule | undefined = undefined,
  Domain extends DomainRule | undefined = undefined,
>(def: defCommand<Mentions, Many, Quoted, Query, Domain>): Command;
export function defineCommand(
  def: Pick<Command, "name" | "handler"> &
    Partial<Omit<Command, "type" | "name" | "handler">>,
): Command {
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
    needsQuery: def.needsQuery && { example: String(def.needsQuery.example) },
    handler: def.handler,
  };
}
