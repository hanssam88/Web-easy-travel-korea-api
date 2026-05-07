// Pick<Headers, "get">을 사용해 node/edge 환경 모두 호환
export function getClientIp(headers: Pick<Headers, "get">): string {
  const realIp = headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const vercelForwarded = headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) return vercelForwarded.split(",")[0].trim();

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  return "anonymous";
}
