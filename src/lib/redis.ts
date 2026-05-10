import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Fail-fast at module load — must_fix #7 (spec U1)
if (!process.env.UPSTASH_REDIS_REST_URL) {
  throw new Error("UPSTASH_REDIS_REST_URL missing");
}
if (!process.env.UPSTASH_REDIS_REST_TOKEN) {
  throw new Error("UPSTASH_REDIS_REST_TOKEN missing");
}

export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

export const rl = {
  genTrip: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(5, "1 m"),
    prefix: "rl:gen-trip",
  }),
  refineTrip: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "1 m"),
    prefix: "rl:refine-trip",
  }),
  default: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 m"),
    prefix: "rl:default",
  }),
  genTripDay: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(50, "1 d"),
    prefix: "rl:gen-trip:day",
  }),
  refineTripDay: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(200, "1 d"),
    prefix: "rl:refine-trip:day",
  }),
  defaultDay: new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(1000, "1 d"),
    prefix: "rl:default:day",
  }),
};
