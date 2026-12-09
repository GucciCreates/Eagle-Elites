import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

// A PNG of the app mark (app/icon.svg) for the iPhone home screen and for
// trip-alert notifications (public/sw.js), which can't show SVG icons.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default async function AppleIcon() {
  const svg = await readFile(join(process.cwd(), 'app', 'icon.svg'), 'utf8');
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#0b0f16' }}>
        <img src={src} width={size.width} height={size.height} alt="" />
      </div>
    ),
    size,
  );
}
