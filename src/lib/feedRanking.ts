import type { Post } from "@/types";

export type FeedFilter = "trending" | "latest" | "hot";

type RankingStats = {
  nowMs: number;
  avgWeightedEngagement: number;
  avgComments: number;
  velocityScale: number;
};

export function toEpochMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (
    value &&
    typeof value === "object" &&
    "seconds" in value &&
    typeof (value as { seconds: number }).seconds === "number"
  ) {
    return (value as { seconds: number }).seconds * 1000;
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function safeNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function postAgeHours(post: Post, nowMs: number): number {
  const ageMs = Math.max(0, nowMs - toEpochMs(post.createdAt));
  return ageMs / (1000 * 60 * 60);
}

function weightedEngagement(post: Post): number {
  const likes = safeNonNegative(post.likes);
  const comments = safeNonNegative(post.comments);
  return likes + comments * 2.4;
}

function computeHotScore(post: Post, nowMs: number): number {
  const ageHours = postAgeHours(post, nowMs);
  const interactions = weightedEngagement(post) + 1;
  return interactions / Math.pow(ageHours + 2, 1.45);
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function buildRankingStats(posts: Post[], nowMs: number): RankingStats {
  if (posts.length === 0) {
    return {
      nowMs,
      avgWeightedEngagement: 1,
      avgComments: 1,
      velocityScale: 1,
    };
  }

  let weightedSum = 0;
  let commentsSum = 0;
  let velocitySum = 0;

  for (const post of posts) {
    const interactions = weightedEngagement(post);
    const comments = safeNonNegative(post.comments);
    const ageHours = postAgeHours(post, nowMs);
    const velocity = interactions / Math.pow(ageHours + 2, 1.35);

    weightedSum += interactions;
    commentsSum += comments;
    velocitySum += velocity;
  }

  return {
    nowMs,
    avgWeightedEngagement: Math.max(1, weightedSum / posts.length),
    avgComments: Math.max(1, commentsSum / posts.length),
    velocityScale: Math.max(1, velocitySum / posts.length),
  };
}

function inferTrendingScore(post: Post, stats: RankingStats): number {
  const likes = safeNonNegative(post.likes);
  const comments = safeNonNegative(post.comments);
  const ageHours = postAgeHours(post, stats.nowMs);
  const interactions = likes + comments * 2.4;

  // Lightweight model inference over normalized engagement features.
  const engagementFeature =
    Math.log1p(interactions) - Math.log1p(stats.avgWeightedEngagement);
  const discussionFeature =
    Math.log1p(comments) - Math.log1p(stats.avgComments);
  const freshnessFeature = Math.exp(-ageHours / 20);
  const qualityFeature = (likes + 1) / (likes + comments + 2);
  const mediaFeature = post.images?.length ? 1 : 0;
  const flairFeature = post.carTag ? 1 : 0;
  const agePenalty = Math.log1p(ageHours);

  const linearScore =
    -0.35 +
    1.25 * engagementFeature +
    0.75 * discussionFeature +
    0.9 * freshnessFeature +
    1.1 * qualityFeature +
    0.2 * mediaFeature +
    0.1 * flairFeature -
    0.55 * agePenalty;

  const relevanceProbability = sigmoid(linearScore);
  const velocity = interactions / Math.pow(ageHours + 2, 1.35);
  const normalizedVelocity = velocity / stats.velocityScale;

  return relevanceProbability * 0.72 + normalizedVelocity * 0.28;
}

// Epsilon for floating-point score comparisons. Scores within this range
// are considered tied, allowing secondary tiebreakers to take effect.
const SCORE_EPSILON = 1e-9;

export function sortPostsForFeed(
  posts: Post[],
  filter: FeedFilter,
  nowMs = Date.now()
): Post[] {
  const sorted = [...posts];
  if (filter === "latest") {
    return sorted.sort((a, b) => toEpochMs(b.createdAt) - toEpochMs(a.createdAt));
  }
  if (filter === "hot") {
    return sorted.sort((a, b) => {
      const delta = computeHotScore(b, nowMs) - computeHotScore(a, nowMs);
      if (Math.abs(delta) > SCORE_EPSILON) return delta;
      return toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
    });
  }

  const stats = buildRankingStats(sorted, nowMs);
  return sorted.sort((a, b) => {
    const delta = inferTrendingScore(b, stats) - inferTrendingScore(a, stats);
    if (Math.abs(delta) > SCORE_EPSILON) return delta;
    const hotDelta = computeHotScore(b, nowMs) - computeHotScore(a, nowMs);
    if (Math.abs(hotDelta) > SCORE_EPSILON) return hotDelta;
    return toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
  });
}
