export function checkAuth(apiKey: string | undefined | null): boolean {
  const secret: string | undefined = process.env.API_SECRET_KEY;
  if (!secret || !apiKey) return false;
  return apiKey === secret;
}
