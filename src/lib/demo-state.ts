import type { Car, Post, User } from "@/types";

export const DEMO_USER_ID = "1";
const STORAGE_KEY = "ncsm:demo-state:v1";

type DemoState = {
  posts?: Post[];
  cars?: Car[];
  likedPosts?: string[];
  savedPosts?: string[];
  likedCars?: string[];
  profile?: Partial<User>;
};

function readState(): DemoState {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" ? (value as DemoState) : {};
  } catch {
    return {};
  }
}

function writeState(state: DemoState): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Demo state is best effort in private/quota-limited browsing contexts.
  }
}

export function readDemoPosts(): Post[] {
  return (readState().posts || []).map((post) => ({
    ...post,
    createdAt: new Date(post.createdAt),
  }));
}

export function writeDemoPosts(posts: Post[]): void {
  writeState({ ...readState(), posts });
}

export function readDemoCars(): Car[] {
  return (readState().cars || []).map((car) => ({
    ...car,
    createdAt: new Date(car.createdAt),
  }));
}

export function writeDemoCars(cars: Car[]): void {
  writeState({ ...readState(), cars });
}

function updateIds(field: "likedPosts" | "savedPosts" | "likedCars", id: string, active: boolean): void {
  const state = readState();
  const ids = new Set(state[field] || []);
  if (active) ids.add(id);
  else ids.delete(id);
  writeState({ ...state, [field]: [...ids] });
}

export function readDemoIds(field: "likedPosts" | "savedPosts" | "likedCars"): Set<string> {
  return new Set(readState()[field] || []);
}

export function writeDemoId(field: "likedPosts" | "savedPosts" | "likedCars", id: string, active: boolean): void {
  updateIds(field, id, active);
}

export function readDemoProfile(fallback: User): User {
  return { ...fallback, ...readState().profile, uid: DEMO_USER_ID };
}

export function writeDemoProfile(profile: Partial<User>): void {
  writeState({ ...readState(), profile: { ...readState().profile, ...profile } });
}
