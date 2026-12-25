import type { SupportedLangs } from "../lang";

export const TABLES = {
  users: `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        pn TEXT,
        name TEXT NOT NULL DEFAULT '',
        money INTEGER NOT NULL DEFAULT 0,
        xp INTEGER NOT NULL DEFAULT 0,
        level INTEGER NOT NULL DEFAULT 1,
        language TEXT
    ) WITHOUT ROWID`,
  chats: `CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY,
        primaryBot TEXT NOT NULL DEFAULT '',
        nsfw INTEGER NOT NULL DEFAULT 0,
        welcome INTEGER NOT NULL DEFAULT 0,
        welcomeMessage TEXT NOT NULL DEFAULT '',
        byeMessage TEXT NOT NULL DEFAULT ''
    ) WITHOUT ROWID`,
  settings: `CREATE TABLE IF NOT EXISTS settings (
        id TEXT PRIMARY KEY,
        language TEXT
    ) WITHOUT ROWID`,
} as const;

export const indexes: string[] = [];

export type users = {
  /** LID, or the phone number JID while the LID is unknown */
  id: string;
  /** phone number JID, when known */
  pn: string | null;
  name: string;
  money: number;
  xp: number;
  level: number;
  language: SupportedLangs | null;
};

export type userColumns = users & { language: SupportedLangs };

export type chats = {
  id: string;
  primaryBot: string;
  nsfw: number;
  welcome: number;
  welcomeMessage: string;
  byeMessage: string;
};

export type settings = {
  id: string;
  language: SupportedLangs | null;
};

export type TableMap = {
  users: users;
  chats: chats;
  settings: settings;
};
export type TableName = keyof TableMap;

export function defaultUser(id: string): users {
  return {
    id,
    pn: null,
    name: "",
    money: 0,
    xp: 0,
    level: 1,
    language: null,
  };
}

export function defaultChat(id: string): chats {
  return {
    id,
    primaryBot: "",
    nsfw: 0,
    welcome: 0,
    welcomeMessage: "",
    byeMessage: "",
  };
}

export function defaultSettings(id: string): settings {
  return { id, language: null };
}

export const DEFAULTS: { [K in TableName]: (id: string) => TableMap[K] } = {
  users: defaultUser,
  chats: defaultChat,
  settings: defaultSettings,
};

export const COLUMNS: { [K in TableName]: ReadonlySet<string> } = {
  users: new Set(Object.keys(defaultUser(""))),
  chats: new Set(Object.keys(defaultChat(""))),
  settings: new Set(Object.keys(defaultSettings(""))),
};
