/**
 * Seeds sample images into the default collections so the site runs and
 * looks right on first launch. Generates varied-aspect gradient images with
 * sharp (no binary assets committed). Replace these by dropping your own
 * photos into data/collections/<Collection Name>/.
 *
 * Usage: npm run seed
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DATA_DIR = process.env.DATA_DIR || 'data/collections';

const COLLECTIONS = ['Monthly Favourites', 'Film', 'Digital', 'Mobile'];

// A palette of pleasant gradient pairs.
const PALETTES = [
	['#7fb069', '#264653'],
	['#e9c46a', '#e76f51'],
	['#2a9d8f', '#264653'],
	['#f4a261', '#e76f51'],
	['#8ecae6', '#023047'],
	['#ffb703', '#fb8500'],
	['#cdb4db', '#6d6875'],
	['#a8dadc', '#457b9d']
];

// Varied aspect ratios so the justified grid looks natural.
const SHAPES = [
	[1600, 1067], // 3:2 landscape
	[1067, 1600], // 2:3 portrait
	[1600, 1600], // square
	[1600, 900], // 16:9
	[1200, 1500], // 4:5
	[1800, 1000]
];

function svgGradient(w, h, from, to, label) {
	return Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
			<defs>
				<linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
					<stop offset="0%" stop-color="${from}"/>
					<stop offset="100%" stop-color="${to}"/>
				</linearGradient>
			</defs>
			<rect width="100%" height="100%" fill="url(#g)"/>
			<text x="50%" y="50%" fill="rgba(255,255,255,0.55)" font-family="sans-serif"
				font-size="${Math.round(Math.min(w, h) / 10)}" text-anchor="middle"
				dominant-baseline="middle">${label}</text>
		</svg>`
	);
}

async function seedCollection(name, count) {
	const dir = path.join(DATA_DIR, name);
	await fs.mkdir(dir, { recursive: true });
	for (let i = 0; i < count; i++) {
		const [w, h] = SHAPES[i % SHAPES.length];
		const [from, to] = PALETTES[(i + name.length) % PALETTES.length];
		const svg = svgGradient(w, h, from, to, `${name} ${i + 1}`);
		const out = path.join(dir, `sample-${String(i + 1).padStart(2, '0')}.jpg`);
		await sharp(svg).jpeg({ quality: 82 }).toFile(out);
	}
	console.log(`  seeded ${count} images → ${dir}`);
}

async function main() {
	console.log('Seeding sample images...');
	await seedCollection(COLLECTIONS[0], 5); // favourites: fewer, larger
	for (const name of COLLECTIONS.slice(1)) {
		await seedCollection(name, 9);
	}
	console.log('Done. Run "npm run dev" and open the site.');
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
