import type { UserContext } from './types.ts';

export const OWNER_CONTEXT: UserContext = { role: 'owner' };

export function canEditSession(ctx: UserContext): boolean {
  return ctx.role === 'owner' || ctx.role === 'editor';
}

export function canModerate(_ctx: UserContext): boolean {
  return false; // v2
}
