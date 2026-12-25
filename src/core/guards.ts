import { areJidsSameUser } from "@skidy89/pawsocket";
import type { CommandContext } from "./commands";
import type { CommandChecks } from "./registry";

const ADMIN_ROLES = new Set(["admin", "superadmin"]);

async function isGroupAdmin(
  { sock, m }: CommandContext,
  ids: readonly (string | undefined)[],
): Promise<boolean> {
  if (!m.isGroup) {
    return false;
  }
  const { participants } = await sock.groups.get(m.chat);
  return participants.some(
    ({ jid, lid, pn, role }) =>
      role !== undefined &&
      ADMIN_ROLES.has(role) &&
      ids.some((id) =>
        [jid, lid, pn].some((address) => areJidsSameUser(address, id)),
      ),
  );
}

export const groupGuards: Pick<CommandChecks, "isAdmin" | "isBotAdmin"> = {
  isAdmin: async (ctx) =>
    isGroupAdmin(ctx, [ctx.m.key.senderJid, ctx.m.key.senderAlt]),
  isBotAdmin: async (ctx) => {
    const { me } = ctx.sock.auth.creds;
    return isGroupAdmin(ctx, [me?.id, me?.lid]);
  },
};
