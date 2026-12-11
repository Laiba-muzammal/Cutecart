import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REAL_PHOTO_KEYS, REAL_IMAGE_EXTENSIONS } from './imageKeys.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRODUCTS_JSON = path.resolve(__dirname, '../data/products.json');
const PRODUCTS_DIR = path.resolve(__dirname, '../../../client/public/assets/products');
const MAX_BYTES = 300 * 1024; // 300 KB

async function main() {
  const products = JSON.parse(await fs.readFile(PRODUCTS_JSON, 'utf8'));
  const validKeys = new Set(products.map((p) => p.imageKey || p.slug));
  const allowedExts = new Set([...REAL_IMAGE_EXTENSIONS, '.svg']);

  let entries = [];
  try {
    entries = await fs.readdir(PRODUCTS_DIR, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.log(`[images:check] Directory does not exist yet: ${PRODUCTS_DIR}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  const filesByKey = new Map();
  const oversized = [];
  const wrongNames = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    const base = path.basename(entry.name, path.extname(entry.name));
    const fullPath = path.join(PRODUCTS_DIR, entry.name);
    const stat = await fs.stat(fullPath);

    if (stat.size > MAX_BYTES) {
      oversized.push({ file: entry.name, kb: Math.round(stat.size / 1024) });
    }

    if (!allowedExts.has(ext) || !validKeys.has(base)) {
      wrongNames.push(entry.name);
      continue;
    }

    if (REAL_IMAGE_EXTENSIONS.includes(ext)) {
      if (!filesByKey.has(base)) {
        filesByKey.set(base, entry.name);
      }
    }
  }

  const realFound = [];
  const stillPlaceholder = [];

  for (const key of REAL_PHOTO_KEYS) {
    if (filesByKey.has(key)) {
      realFound.push(`${key} -> ${filesByKey.get(key)}`);
    } else {
      stillPlaceholder.push(key);
    }
  }

  console.log(`=== CuteCart Product Images Check ===`);
  console.log(`30 Priority Keys: ${realFound.length}/30 have real photos, ${stillPlaceholder.length}/30 are placeholders.`);
  if (realFound.length > 0) {
    console.log(`\nReal photos found (${realFound.length}):`);
    for (const item of realFound) console.log(`  + ${item}`);
  }
  if (stillPlaceholder.length > 0) {
    console.log(`\nStill using placeholders (${stillPlaceholder.length}):`);
    for (const key of stillPlaceholder) console.log(`  - ${key}`);
  }
  if (oversized.length > 0) {
    console.log(`\nFiles larger than 300 KB (${oversized.length}):`);
    for (const item of oversized) console.log(`  ! ${item.file} (${item.kb} KB)`);
  } else {
    console.log(`\nOversized files (>300 KB): none`);
  }
  if (wrongNames.length > 0) {
    console.log(`\nUnexpected / wrongly named files (${wrongNames.length}):`);
    for (const name of wrongNames) console.log(`  ? ${name}`);
  } else {
    console.log(`Wrongly named files: none`);
  }
}

await main();
