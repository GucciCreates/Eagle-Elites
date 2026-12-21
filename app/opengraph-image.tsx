import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = 'Eagles Elite — student & staff transport across Islamabad, Rawalpindi and Wah Cantt';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Claims here must match the landing page: nothing it doesn't say itself. */
const CHIPS = ['Door-to-campus vans', 'Driver named before every trip', 'SECP registered'];

export default async function Image() {
  // The same logo file the site header uses, so the share card never goes stale.
  const logo = await readFile(join(process.cwd(), 'public/brand/logo.png'), 'base64');
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 72,
          position: 'relative',
          color: '#101418',
          background:
            'linear-gradient(#dff1fb, #fbfaf6 75%)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <img src={`data:image/png;base64,${logo}`} width={112} height={112} alt="" />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 34, fontWeight: 800 }}>Eagles Elite</div>
            <div style={{ fontSize: 24, color: '#56606b' }}>Student & staff transport</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 84, fontWeight: 900, lineHeight: 1, letterSpacing: -3 }}>Your daily ride to campus,</div>
          <div style={{ fontSize: 84, fontWeight: 900, lineHeight: 1.1, letterSpacing: -3}}>handled.</div>
        </div>

        <div style={{ display: 'flex', gap: 16, fontSize: 24, color: '#101418' }}>
          {CHIPS.map((t) => (
            <div
              key={t}
              style={{
                display: 'flex',
                padding: '12px 22px',
                borderRadius: 999,
                border: '1px solid #cfcbc0',
                background: '#ffffff',
              }}
            >
              {t}
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 16, display: 'flex' }}>
          {['#f4b400', '#8fd0f2', '#1e9b47', '#a4583c'].map((colour) => (
            <div key={colour} style={{ flex: 1, background: colour }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
