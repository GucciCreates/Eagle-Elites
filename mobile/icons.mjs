// Makes the app's icons and opening pictures from logo.svg. Only needed again if the logo changes: node icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp'; // comes with the website's own packages
import { sealPieces, SIZE } from './seal.ts';

const svg = readFileSync(new URL('logo.svg', import.meta.url));
const out = (path) => new URL(path, import.meta.url).pathname;

/** The round seal, cut out of its white square. */
async function seal(size) {
  const circle = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
  return sharp(svg, { density: 300 }).resize(size).composite([{ input: circle, blend: 'dest-in' }]).png().toBuffer();
}
/** The seal in the middle of a square, filling `share` of it. */
async function save(path, size, share, background) {
  const image = sharp({ create: { width: size, height: size, channels: 4, background } }).composite([{ input: await seal(Math.round(size * share)) }]);
  // Apple refuses an icon with see-through parts.
  await (background === 'transparent' ? image : image.flatten({ background }).removeAlpha()).png({ compressionLevel: 9 }).toFile(out(path));
}

const ios = 'ios/App/App/Assets.xcassets';
const jobs = [save(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 0.94, '#ffffff')];
// The first picture while the app starts: the eagle alone, still. src/opening.ts carries on from exactly this one.
const { eagle } = sealPieces();
const still = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><circle cx="${SIZE / 2}" cy="${SIZE / 2}" r="${SIZE / 2}" fill="#fff"/>${eagle.map((path) => path.markup).join('')}</svg>`);
// Only the eagle: LaunchScreen.storyboard paints the sky and makes it 18% of the screen's height. A picture of the
// whole screen is too big for an iPhone to draw this early, and it shows black instead. 172 points is the tallest iPhone's.
jobs.push(sharp(still, { density: 300 }).resize(172 * 3).png({ compressionLevel: 9 }).toFile(out(`${ios}/Splash.imageset/splash-eagle@3x.png`)));
// Android draws it from lines, 288dp wide with the middle two thirds showing: 64% of that is the 184px in src/opening.ts.
const canvas = SIZE / 0.64;
const edge = (canvas - SIZE) / 2;
const half = SIZE / 2;
writeFileSync(out('android/app/src/main/res/drawable/splash_eagle.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by icons.mjs from logo.svg. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="288dp" android:height="288dp" android:viewportWidth="${canvas}" android:viewportHeight="${canvas}">
    <group android:translateX="${edge}" android:translateY="${edge}">
        <path android:fillColor="#FFFFFF" android:pathData="M0,${half}a${half},${half} 0,1 1,${SIZE} 0a${half},${half} 0,1 1,-${SIZE} 0Z" />
${eagle.map((path) => `        <path android:fillColor="${path.fill === '#000' ? '#000000' : path.fill}" android:fillType="evenOdd" android:pathData="${path.d}" />`).join('\n')}
    </group>
</vector>
`);
// The small picture beside an alert: the eagle alone, in one colour.
const lines = eagle[0].d;
const { info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><path d="${lines}"/></svg>`)).trim().toBuffer({ resolveWithObject: true });
const side = Math.max(info.width, info.height) * 1.08;
writeFileSync(out('android/app/src/main/res/drawable/ic_alert.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by icons.mjs from logo.svg. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="${side}" android:viewportHeight="${side}">
    <group android:translateX="${(side - info.width) / 2 + info.trimOffsetLeft}" android:translateY="${(side - info.height) / 2 + info.trimOffsetTop}">
        <path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="${lines}" />
    </group>
</vector>
`);
for (const [density, scale] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  const res = `android/app/src/main/res/mipmap-${density}`;
  jobs.push(save(`${res}/ic_launcher.png`, 48 * scale, 0.96, '#ffffff'), save(`${res}/ic_launcher_round.png`, 48 * scale, 1, 'transparent'));
  // Phones cut this one to their own shape: only the middle two thirds is always seen.
  jobs.push(save(`${res}/ic_launcher_foreground.png`, 108 * scale, 0.64, 'transparent'));
}
await Promise.all(jobs);
