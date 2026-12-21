import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Script = { src: string; onerror?: () => void; remove: () => void };
let scripts: Script[] = [];
let page: Record<string, unknown>;

/** A fresh copy of the loader, as on a newly opened page. */
async function loader(key = 'test-placeholder') {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_GOOGLE_MAPS_KEY', key);
  return import('@/lib/map/google');
}
const arrive = () => {
  page.google = { maps: { importLibrary: async (name: string) => (name === 'core' ? { LatLng: class {} } : { Map: class {} }) } };
  (page.__eeMapsReady as () => void)();
};

beforeEach(() => {
  vi.useFakeTimers();
  scripts = [];
  page = { setTimeout, clearTimeout };
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', {
    createElement: () => ({ src: '', remove: vi.fn() }),
    head: { append: (script: Script) => scripts.push(script) },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('loading Google Maps', () => {
  it('asks Google for nothing without a key', async () => {
    const google = await loader('');
    expect(google.hasGoogleKey).toBe(false);
    await expect(google.loadGoogleMaps()).rejects.toThrow('off');
    expect(scripts).toHaveLength(0);
  });

  it('loads once, however many maps ask', async () => {
    const google = await loader();
    const both = [google.loadGoogleMaps(), google.loadGoogleMaps()];
    arrive();
    const [first, second] = await Promise.all(both);
    expect(first).toBe(second);
    expect(first).toMatchObject({ Map: expect.any(Function), LatLng: expect.any(Function) });
    expect(scripts).toHaveLength(1);
    expect(scripts[0].src).toContain('region=PK');
  });

  it('gives up on a dead connection, and the next try starts afresh', async () => {
    const google = await loader();
    const failed = expect(google.loadGoogleMaps()).rejects.toThrow('could not be reached');
    scripts[0].onerror!();
    await failed;
    const slow = expect(google.loadGoogleMaps()).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(15_000);
    await slow;
    const third = google.loadGoogleMaps();
    arrive();
    await expect(third).resolves.toBeTruthy();
    expect(scripts).toHaveLength(3);
  });

  it('tells every open map once when Google refuses the key, and stops asking', async () => {
    const google = await loader();
    const told = vi.fn();
    google.onRefused(told);
    const loading = google.loadGoogleMaps();
    arrive();
    await loading;
    (page.gm_authFailure as () => void)();
    (page.gm_authFailure as () => void)();
    expect(told).toHaveBeenCalledTimes(1);
    expect(google.isRefused()).toBe(true);
    await expect(google.loadGoogleMaps()).rejects.toThrow('off');
  });
});

describe('the first view', () => {
  it('holds every pin, and never closes in on one parked van', async () => {
    const { boxAround } = await loader();
    expect(boxAround([])).toBeNull();
    const one = boxAround([{ lat: 33.6, lng: 73 }])!;
    expect(one.north - one.south).toBeCloseTo(0.007);
    expect((one.north + one.south) / 2).toBeCloseTo(33.6);
    expect(boxAround([{ lat: 33.6, lng: 73 }, { lat: 33.7, lng: 72.8 }])).toEqual({ south: 33.6, north: 33.7, west: 72.8, east: 73 });
  });
});
