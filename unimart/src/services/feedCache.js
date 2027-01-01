// Only cache public listing data in memory. A new session detaches old
// writers, so a delayed response cannot populate another login's cache.
let feed = new Map();
export function resetFeedCache() { feed = new Map(); }
export function getFeedCache() { return feed; }
export function readFeed(key) {
  const hit = feed.get(key);
  return hit && Date.now() - hit.time < 120000 ? hit.data : undefined;
}
export function saveFeed(session, key, data) {
  if (session !== feed) return;
  feed.set(key, { time: Date.now(), data });
}
