/**
 * The 30 priority product image keys for real product photography (T4.6).
 * Users can drop <key>.jpg | .jpeg | .png | .webp into client/public/assets/products/.
 */
export const REAL_PHOTO_KEYS = [
  'notebook-dotgrid',
  'notebook-spiral',
  'journal-hardcover',
  'pens-gel',
  'pen-fountain',
  'pen-ballpoint',
  'pencils-hb',
  'pencils-colored',
  'pencil-mechanical',
  'highlighters-pastel',
  'markers-permanent',
  'brush-pens',
  'planner-weekly',
  'planner-daily',
  'planner-study',
  'stickers-sheet',
  'stickers-aesthetic',
  'stickers-planner',
  'washi-set',
  'washi-pastel',
  'tape-masking',
  'case-canvas',
  'case-zipper',
  'case-box',
  'art-watercolor',
  'art-sketchbook',
  'art-acrylic',
  'desk-organizer',
  'desk-sticky-notes',
  'desk-clips',
];

export const REAL_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

/**
 * Existing starter photos in client/public/assets/ used ONLY when no real photo
 * has been dropped into client/public/assets/products/ for these matching keys.
 */
export const LEGACY_ASSET_FALLBACKS = {
  'sakura-bloom-hardcover-notebook': 'product-notebook.jpg',
  'pens-gel': 'product-pens.jpg',
  'stickers-sheet': 'product-stickers.jpg',
  'washi-set': 'product-washi.jpg',
  'case-zipper': 'product-pencilcase.jpg',
  'planner-weekly': 'product-planner.jpg',
};
