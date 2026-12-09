import type { MetadataRoute } from 'next';
import { BRAND } from '@/lib/brand';

/** Lets riders add the portal to their home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND.name} Rider Portal`,
    short_name: BRAND.name,
    description: 'Your trips, timetable, payments and updates with Eagle Elites.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#070b10',
    theme_color: '#070b10',
    // Rendered from app/icon.svg; replace these files when the official logo arrives.
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
}
