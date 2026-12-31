/**
 * Client-only auth helpers for static deployments (e.g. GitHub Pages) with no backend server.
 * Avoids calling Express /api/auth/* routes that would return 404 on static hosting.
 */
export async function fetchSeedPasswordStatus(): Promise<{ hasServerSeedPassword: boolean }> {
  return { hasServerSeedPassword: false };
}

export async function verifyServerSeedPassword(_password: string): Promise<boolean> {
  return false;
}
