import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGACY_ASSET_FALLBACKS, REAL_IMAGE_EXTENSIONS } from './imageKeys.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_PRODUCTS_ASSETS_DIR = path.resolve(
  __dirname,
  '../../../client/public/assets/products'
);
export const DEFAULT_LEGACY_ASSETS_DIR = path.resolve(
  __dirname,
  '../../../client/public/assets'
);

/**
 * Resolve the public image URL path for a product's imageKey.
 * Priority:
 *   1. client/public/assets/products/<key>.{jpg,jpeg,png,webp} -> /assets/products/<file>
 *   2. Existing starter asset in client/public/assets/ for matching legacy keys -> /assets/<file>
 *   3. Placeholder SVG in client/public/assets/products/<key>.svg -> /assets/products/<key>.svg
 *
 * @param {string} imageKey
 * @param {{ productsDir?: string, legacyDir?: string }} [options]
 * @returns {string}
 */
export function resolveProductImage(
  imageKey,
  {
    productsDir = DEFAULT_PRODUCTS_ASSETS_DIR,
    legacyDir = DEFAULT_LEGACY_ASSETS_DIR,
  } = {}
) {
  for (const ext of REAL_IMAGE_EXTENSIONS) {
    const filename = `${imageKey}${ext}`;
    if (fs.existsSync(path.join(productsDir, filename))) {
      return `/assets/products/${filename}`;
    }
  }

  const legacyFile = LEGACY_ASSET_FALLBACKS[imageKey];
  if (legacyFile && fs.existsSync(path.join(legacyDir, legacyFile))) {
    return `/assets/${legacyFile}`;
  }

  return `/assets/products/${imageKey}.svg`;
}
