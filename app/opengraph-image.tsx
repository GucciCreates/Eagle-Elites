import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const alt = 'Eagle Elites — student & staff transport across Islamabad, Rawalpindi and Wah Cantt';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Claims here must match the landing page: nothing it doesn't say itself. */
const CHIPS = ['Door-to-campus vans', 'Driver named before every trip', 'SECP registered'];

export default async function Image() {
  // The same logo file the site header uses, so the share card never goes stale.
  const logo = await readFile(join(process.cwd(), 'public/brand/logo.svg'), 'base64');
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
          color: 'white',
          background:
            'radial-gradient(circle at 12% 12%, rgba(250,204,21,0.28), transparent 42%), radial-gradient(circle at 90% 85%, rgba(56,189,248,0.16), transparent 40%), #070b10',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <img src={`data:image/svg+xml;base64,${logo}`} width={72} height={72} alt="" />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: 34, fontWeight: 800 }}>Eagle Elites</div>
            <div style={{ fontSize: 18, letterSpacing: 4, color: '#a1a1aa' }}>STUDENT & STAFF TRANSPORT</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 84, fontWeight: 900, lineHeight: 1, letterSpacing: -3 }}>Your daily ride to campus,</div>
          <div style={{ fontSize: 84, fontWeight: 900, lineHeight: 1.1, letterSpacing: -3, color: '#facc15' }}>handled.</div>
        </div>

        <div style={{ display: 'flex', gap: 16, fontSize: 24, color: '#e4e4e7' }}>
          {CHIPS.map((t) => (
            <div
              key={t}
              style={{
                display: 'flex',
                padding: '12px 22px',
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.18)',
                background: 'rgba(255,255,255,0.05)',
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
