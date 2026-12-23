import { readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Generate small local previews while preserving every original.
const root = path.resolve('public');
const folders = ['images/calculator', 'images/catalog-products', 'products-v4'];
const entries = {};
for (const folder of folders) {
  const files = await readdir(path.join(root, folder), { withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || !/\.(png|jpe?g|webp)$/i.test(file.name)) continue;
    const original = folder + '/' + file.name;
    const target = 'pos-thumbnails/' + original + '.webp';
    const destination = path.join(root, target);
    await mkdir(path.dirname(destination), { recursive: true });
    await sharp(path.join(root, original)).rotate().resize(128, 128, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toFile(destination);
    entries['/' + original] = '/' + target;
  }
}
await writeFile('src/lib/posThumbnailMap.json', JSON.stringify(entries, null, 2) + '\n');
console.log('Generated', Object.keys(entries).length, 'POS thumbnails');
