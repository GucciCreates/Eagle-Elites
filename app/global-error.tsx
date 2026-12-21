'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/errors/report-client';

// Last-resort screen when the root layout itself fails. It renders its own
// document without the app's stylesheet, so styles are inline.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    if (!(typeof error === 'object' && error && 'digest' in error)) reportClientError(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'linear-gradient(#dff1fb, #fbfaf6)', color: '#101418', fontFamily: 'system-ui, sans-serif' }}>
        <title>Temporary roadblock | Eagles Elite</title>
        <main role="alert" style={{ maxWidth: 420, padding: 32, textAlign: 'center' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- nothing else is loaded on this screen */}
          <img src="/brand/emblem.png" alt="Eagles Elite" width={84} height={84} style={{ borderRadius: '50%' }} />
          <h1 style={{ fontSize: 28, margin: '16px 0 12px' }}>Temporary roadblock</h1>
          <p style={{ color: '#56606b', lineHeight: 1.6, fontSize: 14 }}>Please try again. If it keeps happening, contact us on WhatsApp at 0322 5166580.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 20, minHeight: 48, padding: '0 24px', border: 0, borderRadius: 12, background: '#f4b400', color: '#101418', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
