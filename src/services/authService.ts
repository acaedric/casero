export async function fetchSeedPasswordStatus(): Promise<{ hasServerSeedPassword: boolean }> {
  try {
    const res = await fetch('/api/auth/seed-status');
    if (!res.ok) return { hasServerSeedPassword: false };
    const data = (await res.json()) as { hasServerSeedPassword?: boolean };
    return { hasServerSeedPassword: Boolean(data.hasServerSeedPassword) };
  } catch {
    return { hasServerSeedPassword: false };
  }
}

export async function verifyServerSeedPassword(password: string): Promise<boolean> {
  const res = await fetch('/api/auth/verify-seed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { valid?: boolean };
  return Boolean(data.valid);
}
