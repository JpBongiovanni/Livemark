/**
 * Collaborator sessions — not implemented in v1.
 *
 * Future plan:
 *   1. Owner creates a shared session id (same StreamSession.id).
 *   2. Owner grants a short-lived token (QR / copy link) scoped to that session.
 *   3. Mods may ADD TimestampMark only (source stays 'hotkey' | 'button').
 *   4. Editors may edit titles; owner remains the only exporter.
 *   5. Storage stays the same shapes — a sync adapter writes the same keys.
 * Do not rewrite storage.ts / session.ts / UI shell for this; add a transport.
 */

export function createInviteToken(_sessionId: string): never {
  throw new Error('collab.createInviteToken: v2');
}

export function canAddMarksAsMod(): boolean {
  return false;
}
