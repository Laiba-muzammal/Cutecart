import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REAL_IMAGE_EXTENSIONS } from './imageKeys.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRODUCTS_JSON = path.resolve(__dirname, '../data/products.json');
const OUT_DIR = path.resolve(__dirname, '../../../client/public/assets/products');

const CATEGORY_PALETTES = {
  notebooks: { bg: '#FCE7F3', accent: '#EC4899', text: '#831843', label: 'Notebook' },
  'pens-markers': { bg: '#EDE9FE', accent: '#8B5CF6', text: '#4C1D95', label: 'Pens & Markers' },
  stickers: { bg: '#FEF3C7', accent: '#F59E0B', text: '#78350F', label: 'Stickers' },
  'washi-tape': { bg: '#FFE4E6', accent: '#F43F5E', text: '#881337', label: 'Washi Tape' },
  'pencil-cases': { bg: '#DCFCE7', accent: '#10B981', text: '#064E3B', label: 'Pencil Case' },
  planners: { bg: '#E0F2FE', accent: '#0EA5E9', text: '#0C4A6E', label: 'Planner' },
  'sticky-notes': { bg: '#FEF9C3', accent: '#EAB308', text: '#713F12', label: 'Sticky Notes' },
  'art-supplies': { bg: '#F3E8FF', accent: '#A855F7', text: '#581C87', label: 'Art Supplies' },
  'desk-organizers': { bg: '#E0E7FF', accent: '#6366F1', text: '#312E81', label: 'Desk Organizer' },
  'gift-sets': { bg: '#FFEDD5', accent: '#F97316', text: '#7C2D12', label: 'Gift Set' },
};

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTitle(name, maxLen = 24) {
  const words = String(name).split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxLen) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

function renderIcon(categorySlug, accent) {
  switch (categorySlug) {
    case 'notebooks':
    case 'planners':
      return `<rect x="155" y="90" width="90" height="115" rx="10" fill="#ffffff" stroke="${accent}" stroke-width="4"/>
              <line x1="175" y1="90" x2="175" y2="205" stroke="${accent}" stroke-width="3"/>
              <line x1="188" y1="120" x2="230" y2="120" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>
              <line x1="188" y1="142" x2="230" y2="142" stroke="${accent}" stroke-width="3" stroke-linecap="round"/>`;
    case 'pens-markers':
    case 'art-supplies':
      return `<g transform="translate(200,145) rotate(-35)">
                <rect x="-12" y="-58" width="24" height="96" rx="6" fill="#ffffff" stroke="${accent}" stroke-width="4"/>
                <polygon points="-12,38 12,38 0,62" fill="${accent}"/>
              </g>`;
    case 'stickers':
    case 'sticky-notes':
      return `<polygon points="200,88 216,125 256,129 225,155 234,195 200,174 166,195 175,155 144,129 184,125" fill="#ffffff" stroke="${accent}" stroke-width="4" stroke-linejoin="round"/>`;
    case 'washi-tape':
      return `<circle cx="200" cy="145" r="52" fill="#ffffff" stroke="${accent}" stroke-width="4"/>
              <circle cx="200" cy="145" r="20" fill="none" stroke="${accent}" stroke-width="4"/>`;
    default:
      return `<rect x="145" y="105" width="110" height="80" rx="16" fill="#ffffff" stroke="${accent}" stroke-width="4"/>
              <line x1="145" y1="135" x2="255" y2="135" stroke="${accent}" stroke-width="3"/>`;
  }
}

export function buildPlaceholderSvg(product) {
  const palette = CATEGORY_PALETTES[product.categorySlug] || CATEGORY_PALETTES.notebooks;
  const lines = wrapTitle(product.name);
  const textSvg = lines
    .map(
      (line, i) =>
        `<text x="200" y="${262 + i * 26}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="${palette.text}">${escapeXml(line)}</text>`
    )
    .join('\n  ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="${escapeXml(product.name)}">
  <rect width="400" height="400" rx="24" fill="${palette.bg}"/>
  <circle cx="200" cy="145" r="76" fill="#ffffff" fill-opacity="0.55"/>
  ${renderIcon(product.categorySlug, palette.accent)}
  <rect x="125" y="218" width="150" height="24" rx="12" fill="${palette.accent}" fill-opacity="0.16"/>
  <text x="200" y="235" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" fill="${palette.text}">${escapeXml(palette.label.toUpperCase())}</text>
  ${textSvg}
  <text x="200" y="365" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="${palette.text}" fill-opacity="0.65">CuteCart Placeholder</text>
</svg>
`;
}

async function main() {
  const raw = await fs.readFile(PRODUCTS_JSON, 'utf8');
  const products = JSON.parse(raw);
  await fs.mkdir(OUT_DIR, { recursive: true });

  let created = 0;
  let skippedReal = 0;

  for (const product of products) {
    const key = product.imageKey || product.slug;
    let hasRealPhoto = false;
    for (const ext of REAL_IMAGE_EXTENSIONS) {
      try {
        await fs.access(path.join(OUT_DIR, `${key}${ext}`));
        hasRealPhoto = true;
        break;
      } catch {
        // continue checking
      }
    }

    if (hasRealPhoto) {
      skippedReal += 1;
      continue;
    }

    const svgPath = path.join(OUT_DIR, `${key}.svg`);
    const svg = buildPlaceholderSvg(product);
    await fs.writeFile(svgPath, svg, 'utf8');
    created += 1;
  }

  console.log(
    `[generate:images] Generated ${created} placeholder SVGs in ${OUT_DIR} (preserved ${skippedReal} real photos).`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  await main();
}
