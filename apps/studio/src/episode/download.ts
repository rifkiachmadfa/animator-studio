import { request } from '../production/api.js';

/**
 * The browser downloads the ZIP itself. Reading it with fetch fails with "Failed to
 * fetch" when a download manager extension takes over the response.
 */
export async function downloadContext(episodeId: string): Promise<void> {
  // Builds the same export, so a refusal shows as a message and not as a broken download.
  await request(`/episodes/${episodeId}/prompt`);
  const link = document.createElement('a');
  link.href = `/v1/episodes/${episodeId}/context`;
  link.download = ''; // The name comes from Content-Disposition.
  link.click();
}
