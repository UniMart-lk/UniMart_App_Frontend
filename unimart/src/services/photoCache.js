import { Image } from 'expo-image';

// Only public UniMart image objects have thumbnails. Never rewrite signed links.
export function photoPreview(uri, rental = false) {
  if (typeof uri !== 'string') return null;
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    return null;
  }
  if (parsed.search || parsed.hash) return null;
  const match = parsed.pathname.match(
    /^(.*\/storage\/v1\/object\/public\/[^/]+\/)(profiles|marketplace|Rentals)\/(\d+)\/([^/]+)\.(?:jpe?g|png|webp)$/i
  );
  if (!match) return null;
  const [, prefix, folder, user, fileName] = match;
  // Older rental originals were stored in marketplace.
  const target = rental && folder === 'marketplace' ? 'Rentals' : folder;
  const name = fileName.slice(0, fileName.lastIndexOf('.'));
  return `${parsed.origin}${prefix}${target}/${user}/thumbnails/${name}.jpg`;
}

export function avatarUri(user) {
  return user?.userProfile?.profilePictureUrl || user?.userProfile?.avatarUrl ||
    user?.providerProfile?.avatarUrl || user?.avatarUrl || user?.avatar || null;
}

export function warmPhotos(urls) {
  const unique = [...new Set(
    urls.filter((url) =>
      typeof url === 'string' &&
      /^https?:\/\//i.test(url) &&
      /\/storage\/v1\/object\/public\/.+\.(?:jpe?g|png|webp)(?:\?|$)/i.test(url)
    )
  )].slice(0, 60);
  if (unique.length) Image.prefetch(unique, 'memory-disk').catch(() => {});
}

export function warmResponseImages(value) {
  const urls = new Set();
  const imageField = /image|photo|avatar|thumbnail|picture/i;
  let visited = 0;

  const collect = (item, key = '') => {
    if (!item || visited >= 2000) return;
    visited += 1;
    if (typeof item === 'string') {
      if (
        imageField.test(key) &&
        /\/storage\/v1\/object\/public\/.+\.(?:jpe?g|png|webp)(?:\?|$)/i.test(item)
      ) {
        urls.add(photoPreview(item) || item);
      }
      return;
    }
    if (Array.isArray(item)) {
      item.forEach((entry) => collect(entry, key));
      return;
    }
    if (typeof item === 'object') {
      Object.entries(item).forEach(([childKey, child]) => collect(child, childKey));
    }
  };

  collect(value);
  warmPhotos([...urls]);
}
