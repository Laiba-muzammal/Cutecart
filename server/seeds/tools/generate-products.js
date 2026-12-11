import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '../data/products.json');

/**
 * First 30 products: mapped 1-to-1 to the 30 REAL_PHOTO_KEYS.
 */
const PRIORITY_30 = [
  { imageKey: 'notebook-dotgrid', name: 'Dot-Grid Notebook A5', tenantIndex: 0, categorySlug: 'notebooks', price: 1250, colors: ['Blush Pink', 'Sage Green'], sizes: ['A5'] },
  { imageKey: 'notebook-spiral', name: 'Spiral Ruled Notebook A5', tenantIndex: 1, categorySlug: 'notebooks', price: 890, colors: ['Strawberry', 'Milk White'], sizes: ['A5', 'B5'] },
  { imageKey: 'journal-hardcover', name: 'Hardcover Linen Journal', tenantIndex: 2, categorySlug: 'notebooks', price: 1850, colors: ['Midnight', 'Oatmeal'], sizes: ['A5'] },
  { imageKey: 'pens-gel', name: 'Pastel Gel Pen Set (6 Pack)', tenantIndex: 1, categorySlug: 'pens-markers', price: 850, colors: ['Assorted Pastel'], sizes: ['0.5mm'] },
  { imageKey: 'pen-fountain', name: 'Fine-Nib Fountain Pen', tenantIndex: 2, categorySlug: 'pens-markers', price: 3200, colors: ['Rose Gold', 'Emerald'], sizes: ['F Nib', 'EF Nib'] },
  { imageKey: 'pen-ballpoint', name: 'Smooth Ballpoint Pen Set', tenantIndex: 3, categorySlug: 'pens-markers', price: 650, colors: ['Nordic Tone', 'Morandi'], sizes: ['0.7mm'] },
  { imageKey: 'pencils-hb', name: 'Pastel HB Graphite Pencils (12 Pack)', tenantIndex: 0, categorySlug: 'pens-markers', price: 580, colors: ['Pastel Mix'], sizes: ['HB'] },
  { imageKey: 'pencils-colored', name: 'Soft-Core Colored Pencils (24 Pack)', tenantIndex: 2, categorySlug: 'art-supplies', price: 1950, colors: ['24 Shades'], sizes: ['24-Pack'] },
  { imageKey: 'pencil-mechanical', name: 'Kawaii Mechanical Pencil 0.5mm', tenantIndex: 1, categorySlug: 'pens-markers', price: 490, colors: ['Sakura Pink', 'Sky Blue', 'Lavender'], sizes: ['0.5mm'] },
  { imageKey: 'highlighters-pastel', name: 'Mild Pastel Highlighter Set', tenantIndex: 3, categorySlug: 'pens-markers', price: 1150, colors: ['Warm Pastel', 'Cool Pastel'], sizes: ['6-Pack'] },
  { imageKey: 'markers-permanent', name: 'Fine-Point Permanent Markers', tenantIndex: 2, categorySlug: 'pens-markers', price: 980, colors: ['Black', 'Assorted'], sizes: ['6-Pack'] },
  { imageKey: 'brush-pens', name: 'Watercolor Brush Pens (12 Pack)', tenantIndex: 2, categorySlug: 'art-supplies', price: 2450, colors: ['Botanical 12'], sizes: ['12-Pack'], descExtra: 'Ideal for calligraphy and hand lettering.' },
  { imageKey: 'planner-weekly', name: 'Floral Weekly Planner Pad', tenantIndex: 0, categorySlug: 'planners', price: 1350, colors: ['Pink', 'Cream'], sizes: ['B5'] },
  { imageKey: 'planner-daily', name: 'Time-Blocking Daily Planner', tenantIndex: 3, categorySlug: 'planners', price: 1190, colors: ['Blush', 'Mint'], sizes: ['A5', 'A4'] },
  { imageKey: 'planner-study', name: 'Pastel Monthly Study Planner', tenantIndex: 0, categorySlug: 'planners', price: 2200, colors: ['Peach Cream', 'Lilac'], sizes: ['B5'] },
  { imageKey: 'stickers-sheet', name: 'Kawaii Bunny Sticker Sheet', tenantIndex: 1, categorySlug: 'stickers', price: 450, colors: ['Multi'], sizes: ['4-Sheets'] },
  { imageKey: 'stickers-aesthetic', name: 'Aesthetic Botanical Sticker Pack', tenantIndex: 0, categorySlug: 'stickers', price: 690, colors: ['Spring Flora', 'Autumn'], sizes: ['60-Pcs'] },
  { imageKey: 'stickers-planner', name: 'Planner Icon & Tab Stickers', tenantIndex: 3, categorySlug: 'stickers', price: 490, colors: ['Pastel', 'Neutral'], sizes: ['10-Sheets'] },
  { imageKey: 'washi-set', name: 'Cherry Blossom Washi Tape Set', tenantIndex: 1, categorySlug: 'washi-tape', price: 1150, colors: ['Blossom Mix'], sizes: ['15mm x 5m'] },
  { imageKey: 'washi-pastel', name: 'Pastel Grid Washi Tape Rolls', tenantIndex: 3, categorySlug: 'washi-tape', price: 820, colors: ['Mint & Peach', 'Lilac & Lemon'], sizes: ['15mm'] },
  { imageKey: 'tape-masking', name: 'Kraft & Pastel Masking Tape', tenantIndex: 0, categorySlug: 'washi-tape', price: 540, colors: ['Kraft', 'Ivory'], sizes: ['20mm'] },
  { imageKey: 'case-canvas', name: 'Quilted Daisy Canvas Pencil Case', tenantIndex: 0, categorySlug: 'pencil-cases', price: 1190, colors: ['Cream Daisy', 'Sage Daisy'], sizes: ['Standard'] },
  { imageKey: 'case-zipper', name: 'Bunny Ear Zipper Pencil Pouch', tenantIndex: 1, categorySlug: 'pencil-cases', price: 1290, colors: ['Cloud Pink', 'Sky Blue'], sizes: ['Large'] },
  { imageKey: 'case-box', name: 'Hard-Shell Stationery Case Box', tenantIndex: 2, categorySlug: 'pencil-cases', price: 1550, colors: ['Matte Black', 'Dusty Blue'], sizes: ['XL'] },
  { imageKey: 'art-watercolor', name: 'Pocket Watercolor Paint Tin (18 Colors)', tenantIndex: 2, categorySlug: 'art-supplies', price: 2750, colors: ['Pastel Metal Tin'], sizes: ['18-Color'] },
  { imageKey: 'art-sketchbook', name: 'Cold-Pressed Art Sketchbook A4', tenantIndex: 0, categorySlug: 'art-supplies', price: 1650, colors: ['Natural White'], sizes: ['A4', 'A5'] },
  { imageKey: 'art-acrylic', name: 'Pastel Acrylic Paint Marker Set', tenantIndex: 1, categorySlug: 'art-supplies', price: 1890, colors: ['Macaron 12'], sizes: ['12-Pack'] },
  { imageKey: 'desk-organizer', name: 'Acrylic 3-Drawer Desk Organizer', tenantIndex: 3, categorySlug: 'desk-organizers', price: 2650, colors: ['Cream White', 'Clear'], sizes: ['3-Tier'] },
  { imageKey: 'desk-sticky-notes', name: 'Heart & Pastel Sticky Notes Set', tenantIndex: 3, categorySlug: 'sticky-notes', price: 480, colors: ['Morandi', 'Pink'], sizes: ['300-Sheets'] },
  { imageKey: 'desk-clips', name: 'Rose Gold Binder & Paper Clips Set', tenantIndex: 2, categorySlug: 'desk-organizers', price: 620, colors: ['Rose Gold', 'Champagne'], sizes: ['40-Pcs'] },
];

/**
 * Remaining 60 products (includes Sakura Bloom Hardcover Notebook, Calligraphy Starter Gift Box,
 * and Unpublished Draft Sketchbook so M2's search tests remain 100% compatible).
 */
const EXTRA_60 = [
  // Preserve M2 search.test.js fixtures
  {
    id: '50000000-0000-4000-8000-000000000001',
    tenantIndex: 0,
    categorySlug: 'notebooks',
    name: 'Sakura Bloom Hardcover Notebook',
    slug: 'sakura-bloom-hardcover-notebook',
    description: 'Beautiful cherry blossom hardcover notebook with 160gsm dotted cream pages for bullet journaling.',
    status: 'published',
    isBestseller: true,
    price: 1450,
    colors: ['Pink', 'Lavender'],
    sizes: ['A5'],
  },
  {
    id: '50000000-0000-4000-8000-000000000003',
    tenantIndex: 0,
    categorySlug: 'notebooks',
    name: 'Unpublished Draft Sketchbook',
    slug: 'unpublished-draft-sketchbook',
    description: 'Internal seller draft sketchbook that must never appear in public search results.',
    status: 'draft',
    isBestseller: false,
    price: 999,
    colors: ['White'],
    sizes: ['A4'],
  },
  {
    id: '50000000-0000-4000-8000-000000000008',
    tenantIndex: 2,
    categorySlug: 'gift-sets',
    name: 'Calligraphy Starter Gift Box',
    slug: 'calligraphy-starter-gift-box',
    description: 'Curated luxury stationery box containing a fountain pen, 2 ink bottles, wax seal stamp, and linen notebook.',
    status: 'published',
    isBestseller: true,
    price: 4500,
    colors: ['Rose Gold'],
    sizes: ['Gift Box'],
  },
  // 57 more unique PKR stationery products across all 10 categories & 4 stores
  { tenantIndex: 0, categorySlug: 'notebooks', name: 'Matcha Grid Bullet Journal', price: 1350, colors: ['Matcha', 'Cream'], sizes: ['A5'] },
  { tenantIndex: 1, categorySlug: 'notebooks', name: 'Boba Bear Ring Binder Notebook', price: 1490, colors: ['Caramel', 'Peach'], sizes: ['A5', 'B5'] },
  { tenantIndex: 2, categorySlug: 'notebooks', name: 'Fountain Pen Friendly Ivory Pad', price: 2450, colors: ['Ivory', 'White'], sizes: ['A5', 'A4'] },
  { tenantIndex: 3, categorySlug: 'notebooks', name: 'Morandi Pastel Cornell Notebook', price: 950, colors: ['Sage', 'Dusty Rose'], sizes: ['B5'] },
  { tenantIndex: 0, categorySlug: 'notebooks', name: 'Pressed Daisy Pocket Memo Book', price: 450, colors: ['Butter', 'Sky'], sizes: ['A6'] },
  { tenantIndex: 1, categorySlug: 'notebooks', name: 'Cloud Nine Composition Notebook', price: 780, colors: ['Sky Blue', 'Lilac'], sizes: ['B5'] },
  { tenantIndex: 2, categorySlug: 'pens-markers', name: 'Archival Waterproof Fineliner Set', price: 1450, colors: ['Black'], sizes: ['6-Sizes', '9-Sizes'] },
  { tenantIndex: 3, categorySlug: 'pens-markers', name: 'Erasable Thermo Gel Pens (4 Pack)', price: 1120, colors: ['Blue', 'Black', 'Pink'], sizes: ['0.5mm'] },
  { tenantIndex: 0, categorySlug: 'pens-markers', name: 'Metallic Pearl Brush Marker Set', price: 1650, colors: ['Pearl 12'], sizes: ['12-Pack'] },
  { tenantIndex: 1, categorySlug: 'pens-markers', name: 'Scented Macaron Pastel Markers', price: 890, colors: ['Macaron 6'], sizes: ['6-Pack'] },
  { tenantIndex: 2, categorySlug: 'pens-markers', name: 'Dip Pen & Ink Calligraphy Kit', price: 2950, colors: ['Walnut', 'Rosewood'], sizes: ['5-Nibs'] },
  { tenantIndex: 3, categorySlug: 'pens-markers', name: 'Kawaii Cat Paw 0.38mm Gel Pens', price: 650, colors: ['Pink', 'White'], sizes: ['4-Pack'] },
  { tenantIndex: 0, categorySlug: 'stickers', name: 'Holographic Star & Moon Decal Pack', price: 540, colors: ['Iridescent', 'Lilac'], sizes: ['80-Pcs'] },
  { tenantIndex: 1, categorySlug: 'stickers', name: 'Mochi Shiba Inu Flake Stickers', price: 420, colors: ['Shiba Mix'], sizes: ['60-Pcs'] },
  { tenantIndex: 2, categorySlug: 'stickers', name: 'Vintage Wax Seal Gold Foil Stickers', price: 680, colors: ['Antique Gold', 'Rose'], sizes: ['50-Pcs'] },
  { tenantIndex: 3, categorySlug: 'stickers', name: 'Minimalist Alphabet & Number Stickers', price: 390, colors: ['Black', 'White', 'Pastel'], sizes: ['8-Sheets'] },
  { tenantIndex: 1, categorySlug: 'stickers', name: 'Cute Bakery & Pastry Vinyl Stickers', price: 520, colors: ['Pastry Mix'], sizes: ['100-Pcs'] },
  { tenantIndex: 2, categorySlug: 'stickers', name: 'Cottagecore Mushroom PET Sticker Roll', price: 890, colors: ['Forest'], sizes: ['5m Roll'] },
  { tenantIndex: 0, categorySlug: 'washi-tape', name: 'Watercolor Landscape Wide Washi Tape', price: 740, colors: ['Misty Hills', 'Sunset Sea'], sizes: ['30mm'] },
  { tenantIndex: 1, categorySlug: 'washi-tape', name: 'Kawaii Pixel Heart Washi Trio', price: 590, colors: ['Candy Mix'], sizes: ['15mm'] },
  { tenantIndex: 2, categorySlug: 'washi-tape', name: 'Constellation & Zodiac Foil Washi', price: 950, colors: ['Navy Gold', 'Plum Gold'], sizes: ['20mm'] },
  { tenantIndex: 3, categorySlug: 'washi-tape', name: 'Skinny Calendar Grid Washi Tapes', price: 520, colors: ['Monochrome', 'Pastel'], sizes: ['5mm x 12'] },
  { tenantIndex: 0, categorySlug: 'washi-tape', name: 'Pressed Petal Lace Washi Bundle', price: 990, colors: ['Sakura', 'Daisy'], sizes: ['6-Rolls'] },
  { tenantIndex: 2, categorySlug: 'washi-tape', name: 'Antique Manuscript Border Washi Set', price: 1180, colors: ['Sepia', 'Ivory'], sizes: ['8-Rolls'] },
  { tenantIndex: 0, categorySlug: 'pencil-cases', name: 'Velvet Ribbon Bow Stationery Bag', price: 1390, colors: ['Rose', 'Ivory'], sizes: ['Standard'] },
  { tenantIndex: 1, categorySlug: 'pencil-cases', name: 'Clear Milk Carton Stand-Up Case', price: 990, colors: ['Strawberry', 'Banana', 'Blueberry'], sizes: ['Medium'] },
  { tenantIndex: 2, categorySlug: 'pencil-cases', name: 'Vegan Leather Roll-Up Pen Case', price: 2350, colors: ['Tan', 'Espresso'], sizes: ['6-Slot', '12-Slot'] },
  { tenantIndex: 3, categorySlug: 'pencil-cases', name: 'Mesh Dual-Zipper Exam Pencil Pouch', price: 750, colors: ['Pastel Grey', 'Blush'], sizes: ['Large'] },
  { tenantIndex: 3, categorySlug: 'pencil-cases', name: 'Foldable Magnetic Standing Pen Case', price: 1680, colors: ['Matcha', 'Oatmeal'], sizes: ['Standard'] },
  { tenantIndex: 1, categorySlug: 'pencil-cases', name: 'Fluffy Cloud Corduroy Pencil Pouch', price: 1290, colors: ['White', 'Sky Blue'], sizes: ['Large'] },
  { tenantIndex: 0, categorySlug: 'planners', name: 'Habit & Wellness Reflection Journal', price: 1750, colors: ['Sage', 'Terracotta'], sizes: ['A5'] },
  { tenantIndex: 1, categorySlug: 'planners', name: 'Cute Bear Undated Weekly Desk Pad', price: 790, colors: ['Butter', 'Peach'], sizes: ['B5'] },
  { tenantIndex: 2, categorySlug: 'planners', name: 'Executive Linen 2026 Goal Planner', price: 2850, colors: ['Navy', 'Forest Green'], sizes: ['A5'] },
  { tenantIndex: 3, categorySlug: 'planners', name: 'Exam & Assignment Tracker Book', price: 1350, colors: ['Lilac', 'Sky'], sizes: ['B5'] },
  { tenantIndex: 1, categorySlug: 'planners', name: 'Kawaii Meal & Budget Mini Planner', price: 680, colors: ['Pink', 'Mint'], sizes: ['A6'] },
  { tenantIndex: 2, categorySlug: 'planners', name: 'Magnetic Acrylic Fridge Monthly Pad', price: 1950, colors: ['Clear'], sizes: ['A3'] },
  { tenantIndex: 0, categorySlug: 'sticky-notes', name: 'Pastel Gradient Memo Sticky Pad', price: 380, colors: ['Sunset', 'Ocean'], sizes: ['100-Sheets'] },
  { tenantIndex: 1, categorySlug: 'sticky-notes', name: 'Sleeping Kitty Die-Cut Sticky Notes', price: 340, colors: ['Calico', 'Tabby'], sizes: ['80-Sheets'] },
  { tenantIndex: 2, categorySlug: 'sticky-notes', name: 'Kraft & Black Ink Memo Sticky Pad', price: 450, colors: ['Kraft', 'Black'], sizes: ['76x76mm'] },
  { tenantIndex: 3, categorySlug: 'sticky-notes', name: 'Checklist To-Do Sticky Note Stack', price: 420, colors: ['Morandi', 'Pastel'], sizes: ['150-Sheets'] },
  { tenantIndex: 0, categorySlug: 'sticky-notes', name: 'Sakura Petal Shaped Sticky Flags', price: 320, colors: ['Cherry Pink'], sizes: ['200-Flags'] },
  { tenantIndex: 3, categorySlug: 'sticky-notes', name: 'Weekly Kanban Sticky Note Set', price: 650, colors: ['Pastel 4-Pack'], sizes: ['4-Pads'] },
  { tenantIndex: 0, categorySlug: 'art-supplies', name: 'Kneaded Eraser & Blending Stump Kit', price: 580, colors: ['Grey'], sizes: ['8-Piece'] },
  { tenantIndex: 1, categorySlug: 'art-supplies', name: 'Refillable Water Brush Pen Trio', price: 690, colors: ['Clear'], sizes: ['S/M/L'] },
  { tenantIndex: 2, categorySlug: 'art-supplies', name: 'Gold & Copper Metallic Ink Bottle', price: 1490, colors: ['24K Gold', 'Rose Copper'], sizes: ['30ml'] },
  { tenantIndex: 3, categorySlug: 'art-supplies', name: 'Dual-Tip Alcohol Sketch Markers (36)', price: 3890, colors: ['Pastel 36', 'Basic 36'], sizes: ['36-Pack'] },
  { tenantIndex: 3, categorySlug: 'art-supplies', name: 'Soft Pastel Oil Crayons (24 Shades)', price: 1320, colors: ['24-Shades'], sizes: ['24-Pack'] },
  { tenantIndex: 0, categorySlug: 'desk-organizers', name: 'Rotating 360 Pastel Pen Caddy', price: 1490, colors: ['Cream', 'Blush Pink', 'Sage'], sizes: ['5-Slot'] },
  { tenantIndex: 1, categorySlug: 'desk-organizers', name: 'Rabbit Ear Desk Phone & Pen Stand', price: 950, colors: ['White', 'Pink'], sizes: ['Standard'] },
  { tenantIndex: 2, categorySlug: 'desk-organizers', name: 'Bamboo & Felt Modular Desk Tray', price: 2250, colors: ['Natural Bamboo'], sizes: ['3-Piece'] },
  { tenantIndex: 3, categorySlug: 'desk-organizers', name: 'Stackable Washi Tape Dispenser Box', price: 1150, colors: ['Clear', 'Milk White'], sizes: ['Standard'] },
  { tenantIndex: 0, categorySlug: 'desk-organizers', name: 'Rose Gold Wire File & Mail Rack', price: 1890, colors: ['Rose Gold', 'Champagne'], sizes: ['3-Section'] },
  { tenantIndex: 3, categorySlug: 'desk-organizers', name: 'Pastel Pegboard Desk Shelf Kit', price: 3150, colors: ['Cream', 'Mint'], sizes: ['40x30cm'] },
  { tenantIndex: 0, categorySlug: 'gift-sets', name: 'Sakura Journaling Dream Gift Box', price: 3450, colors: ['Sakura Pink'], sizes: ['7-Piece Set'] },
  { tenantIndex: 1, categorySlug: 'gift-sets', name: 'Kawaii Back-to-School Pastel Bundle', price: 2650, colors: ['Pastel Mix', 'Mint Mix'], sizes: ['10-Piece Set'] },
  { tenantIndex: 2, categorySlug: 'gift-sets', name: 'Wax Seal & Vintage Letter Kit', price: 3950, colors: ['Burgundy', 'Emerald'], sizes: ['Deluxe Box'] },
  { tenantIndex: 3, categorySlug: 'gift-sets', name: 'Exam Season Study Essentials Hamper', price: 2990, colors: ['Morandi', 'Lilac'], sizes: ['8-Piece Set'] },
];

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function pad12(num) {
  return String(num).padStart(12, '0');
}

const TENANT_PREFIX = ['PP', 'KC', 'IB', 'PD'];

export function buildProducts() {
  const allTemplates = [
    ...PRIORITY_30.map((p) => ({ ...p, isPriority: true })),
    ...EXTRA_60.map((p) => ({ ...p, isPriority: false })),
  ];

  const products = [];
  let prodNum = 10; // avoid colliding with preserved starter IDs 1, 3, 8
  let varNum = 10;

  for (let idx = 0; idx < allTemplates.length; idx += 1) {
    const item = allTemplates[idx];
    const id = item.id || `50000000-0000-4000-8000-${pad12(prodNum++)}`;
    const slug = item.slug || slugify(item.name);
    const imageKey = item.imageKey || slug;
    const status = item.status || 'published';
    const isBestseller = item.isBestseller ?? idx % 4 === 0;

    const numVariants = Math.min(3, Math.max(1, item.colors.length));
    const variants = [];
    for (let v = 0; v < numVariants; v += 1) {
      const color = item.colors[v % item.colors.length];
      const size = item.sizes[v % item.sizes.length];
      const price = item.price + v * 100;
      const sku = `${TENANT_PREFIX[item.tenantIndex]}-${String(idx + 1).padStart(3, '0')}-${v + 1}`;
      variants.push({
        id: `60000000-0000-4000-8000-${pad12(varNum++)}`,
        sku,
        title: `${color} / ${size}`,
        pricePkr: price.toFixed(2),
        color,
        size,
        stock: 15 + ((idx * 7 + v * 5) % 85),
        lowStockThreshold: 5,
      });
    }

    products.push({
      id,
      tenantIndex: item.tenantIndex,
      categorySlug: item.categorySlug,
      name: item.name,
      slug,
      imageKey,
      description:
        item.description ||
        `${item.name} crafted for stationery lovers in Pakistan. ${item.descExtra || 'Pastel aesthetic finish and reliable everyday quality.'}`,
      status,
      isBestseller,
      variants,
    });
  }

  return products;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const products = buildProducts();
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(products, null, 2)}\n`, 'utf8');
  const variantCount = products.reduce((sum, p) => sum + p.variants.length, 0);
  console.log(
    `[generate:products] Wrote ${products.length} products (${variantCount} variants) to ${OUTPUT_PATH}`
  );
}
