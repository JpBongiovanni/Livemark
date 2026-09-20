/**
 * Entitlements — not implemented in v1.
 * v1 stores last 20 sessions locally with no paywall.
 *
 * Planned entitlements:
 *   unlimitedHistory  — keep more than 20 local sessions
 *   aiDescription     — generate a description from transcript + marks
 *   studioWriteback   — push chapters/captions via youtubeApi
 */

export type Entitlement = 'unlimitedHistory' | 'aiDescription' | 'studioWriteback';

export function hasEntitlement(_key: Entitlement): boolean {
  return true; // v1: everything local is free
}
