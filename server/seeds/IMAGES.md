# Product Images Guide (M4 — T4.6)

## Where to drop real product photos
Put real photos in:
`client/public/assets/products/`

## File naming rules
Name each file `<key>.<ext>` where `<ext>` is one of `.jpg`, `.jpeg`, `.png`, or `.webp` (under **300 KB** recommended).

### The 30 Priority Keys
`notebook-dotgrid`, `notebook-spiral`, `journal-hardcover`, `pens-gel`, `pen-fountain`, `pen-ballpoint`, `pencils-hb`, `pencils-colored`, `pencil-mechanical`, `highlighters-pastel`, `markers-permanent`, `brush-pens`, `planner-weekly`, `planner-daily`, `planner-study`, `stickers-sheet`, `stickers-aesthetic`, `stickers-planner`, `washi-set`, `washi-pastel`, `tape-masking`, `case-canvas`, `case-zipper`, `case-box`, `art-watercolor`, `art-sketchbook`, `art-acrylic`, `desk-organizer`, `desk-sticky-notes`, `desk-clips`

Any product without a real photo automatically uses its `<key>.svg` placeholder (or a matching starter image in `client/public/assets/`).

## 3 commands to run after adding photos
Run from `server/`:
```bash
npm run images:check
npm run seed
```
Then open the website (`npm run dev` in `client/`) and verify the updated product images appear.
