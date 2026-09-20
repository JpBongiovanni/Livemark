/**
 * YouTube Data API — not implemented in v1.
 * Future owner OAuth (chrome.identity) will fill these.
 *
 * Planned:
 *   getMineChannel()           — channel id / title for UserContext
 *   updateVideoDescription()   — write chapter block into the VOD description
 *   uploadCaptionSbv()         — attach exported SBV as a caption track
 */

export async function getMineChannel(): Promise<never> {
  throw new Error('youtubeApi.getMineChannel: v2 (owner OAuth)');
}

export async function updateVideoDescription(_videoId: string, _description: string): Promise<never> {
  throw new Error('youtubeApi.updateVideoDescription: v2 (Studio writeback)');
}

export async function uploadCaptionSbv(_videoId: string, _sbv: string): Promise<never> {
  throw new Error('youtubeApi.uploadCaptionSbv: v2 (Studio writeback)');
}
