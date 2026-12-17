import { readFileSync } from 'node:fs';
import { csvRows } from '../../../src/battery-import';
import { planMotul } from '../../../src/lube-import';

/**
 * The Motul plan of the committed fixture (public columns of the folder's two CSVs, no description text, no dealer price
 * file) with the picture facts the folder really has: pictures that are the same bytes under two names (checked by eye).
 */
const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
export const fixtureProducts = csvRows(read('products.csv'));
export const fixturePacks = csvRows(read('packs.csv'));
export const fixturePictures = read('pictures.txt')
  .split('\n')
  .filter((l) => l !== '');
export const SAME_BYTES: Readonly<Record<string, string>> = {
  'pictures/Car/BIOCLEAN LIQUID.jpg': 'red-can',
  'pictures/Gardening/MOTUL TIMBER 150.jpg': 'red-can',
  'pictures/Car/MOTUL 8000 PERFOMAX 5W40.jpg': 'perfomax-5w40',
  'pictures/Car/MOTUL 8000 PERFORMAX 5W40.jpg': 'perfomax-5w40',
  'pictures/Car/MOTUL 8000 PERFORMAX 5W30 (16932).jpg': 'perfomax-5w30',
  'pictures/Car/MOTUL 8000 PERFORMAX 5W30 (16933).jpg': 'perfomax-5w30',
  'pictures/Car/MOTUL CNGPP 20W50.jpg': 'cngpp',
  'pictures/Car/MOTUL CNGPP 20W50 1 LTR POUCH.jpg': 'cngpp',
  'pictures/Motorcycle and scooter/MOTUL 3100 GOLD 4T 10W30 (13795).jpg': 'gold-10w30-900ml',
  'pictures/Motorcycle and scooter/MOTUL 3100 GOLD 4T 10W30 (13796) - 2.jpg': 'gold-10w30-900ml',
  'pictures/Truck, bus and farm/MOTUL AGRI PLUS 15W40.jpg': 'agri-turbo-15w40',
  'pictures/Truck, bus and farm/MOTUL AGRI TURBO 15W40.jpg': 'agri-turbo-15w40',
};
export const fixturePlan = () =>
  planMotul({
    products: fixtureProducts,
    packs: fixturePacks,
    pictureFiles: fixturePictures,
    pictureExists: () => true,
    pictureHash: (f) => SAME_BYTES[f] ?? f,
  });
