'use client';

import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '@/components/ui/icons';
import { isPlace, type Point } from '@/lib/live-van';
import { boxAround, hasGoogleKey, isRefused, loadGoogleMaps, markRefused, NIGHT, onRefused, type GListener, type GMap, type GoogleMaps, type GOverlay } from '@/lib/map/google';

export type MapPin = {
  key: string;
  kind: 'van' | 'stop' | 'campus';
  point: Point;
  label: string;
  /** Read out for the pin: "EE-12, picking up". */
  says: string;
  tone?: 'good' | 'warn' | 'bad' | 'info' | 'muted';
  /** Its label goes over the dot, away from a neighbour's. */
  over?: boolean;
};

type Props = {
  /** One Google map is kept per slot and used again: every new one is billed, and old ones never leave memory. */
  slot: string;
  /** What the map is of, for screen readers. */
  title: string;
  pins: MapPin[];
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  /** Our own drawing: shown while Google loads, and for good if it can't. */
  children: ReactNode;
  onState?: (state: MapState) => void;
  className?: string;
};
export type MapState = 'waiting' | 'google' | 'drawing';

/** Google Maps with live traffic, or our own drawing whenever Google can't be used. */
export default function GoogleMap(props: Props) {
  if (!hasGoogleKey) return props.children;
  return (
    <Safe fallback={props.children} onFail={() => props.onState?.('drawing')}>
      <Live {...props} />
    </Safe>
  );
}

/** An error inside Google's code stops at the map's edge. */
class Safe extends Component<{ fallback: ReactNode; onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type Kept = { box: HTMLDivElement; map: GMap; maps: GoogleMaps; /** Its streets have been on screen once. */ painted: boolean };
const kept = new Map<string, Kept>();
/**
 * Google's own error boxes: "Something went wrong", and "This page can't load
 * Google Maps correctly" over a darkened map when billing has lapsed. It tells
 * the page nothing in that second case, so the box itself is the only sign.
 */
const broken = (box: HTMLElement) => box.querySelector('.gm-err-container, .dismissButton') !== null;
/** They come with the map or shortly after it. */
const WATCH_MS = 30_000;
const PAINT_MS = 12_000;
const RETRY_MS = 30_000;
const RETRY_MOST_MS = 5 * 60_000;

function open(slot: string, maps: GoogleMaps): Kept {
  const old = kept.get(slot);
  if (old) return old;
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;inset:0';
  const map = new maps.Map(box, {
    center: { lat: 33.67, lng: 73.0 },
    zoom: 12,
    // One finger scrolls the page, two move the map.
    gestureHandling: 'cooperative',
    clickableIcons: false,
    streetViewControl: false,
    mapTypeControl: false,
    fullscreenControl: false,
    cameraControl: false,
    zoomControl: true,
  });
  new maps.TrafficLayer().setMap(map);
  const next = { box, map, maps, painted: false };
  kept.set(slot, next);
  return next;
}

function Live({ slot, title, pins, selected = null, onSelect, children, onState, className = '' }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Kept | null>(null);
  const [state, setState] = useState<MapState>('waiting');
  /** Moved by hand: the map stops following until "Show all" is tapped. */
  const [moved, setMoved] = useState(false);
  const report = useRef(onState);
  useEffect(() => {
    report.current = onState;
  });
  useEffect(() => report.current?.(state), [state]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let off = false;
    let retry: number | undefined;
    let wait = RETRY_MS;
    let paint: number | undefined;
    let mine: Kept | null = null;
    let events: GListener[] = [];
    const watch = new MutationObserver(() => broken(element) && markRefused());
    let watched: number | undefined;

    const giveUp = () => {
      if (off) return;
      window.clearTimeout(paint);
      setState('drawing');
    };
    const start = () => {
      window.clearTimeout(retry);
      if (off || mine) return;
      if (isRefused()) return giveUp();
      loadGoogleMaps()
        .then((maps) => {
          if (off) return;
          const map = open(slot, maps);
          mine = map;
          element.append(map.box);
          watch.observe(element, { childList: true, subtree: true });
          watched = window.setTimeout(() => watch.disconnect(), WATCH_MS);
          const painted = () => {
            window.clearTimeout(paint);
            if (off) return;
            if (isRefused() || broken(element)) return markRefused();
            map.painted = true;
            setState('google');
          };
          events = [map.map.addListener('tilesloaded', painted), map.map.addListener('dragstart', () => setMoved(true))];
          // The streets may still be on their way on a slow signal; the drawing
          // stays up and the map takes over whenever they arrive.
          if (map.painted) setState('google');
          else paint = window.setTimeout(() => (broken(element) ? markRefused() : giveUp()), PAINT_MS);
          setLive(map);
        })
        .catch(() => {
          giveUp();
          if (off || isRefused()) return;
          retry = window.setTimeout(start, wait);
          wait = Math.min(RETRY_MOST_MS, wait * 2);
        });
    };
    start();
    const forget = onRefused(giveUp);
    window.addEventListener('online', start);
    return () => {
      off = true;
      window.clearTimeout(retry);
      window.clearTimeout(paint);
      window.clearTimeout(watched);
      watch.disconnect();
      window.removeEventListener('online', start);
      forget();
      for (const event of events) event.remove();
      mine?.box.remove();
    };
  }, [slot]);

  /* ---------- the pins ---------- */

  const drawn = useRef(new Map<string, Pin>());
  const choose = useRef(onSelect);
  useEffect(() => {
    choose.current = onSelect;
  });
  const places = pins.filter((pin) => isPlace(pin.point));

  useEffect(() => {
    if (!live) return;
    const seen = new Set(places.map((pin) => pin.key));
    for (const [key, pin] of drawn.current) {
      if (seen.has(key)) continue;
      pin.remove();
      drawn.current.delete(key);
    }
    for (const place of places) {
      let pin = drawn.current.get(place.key);
      if (!pin) {
        // Only vans can be picked.
        pin = makePin(live, place.point, place.kind === 'van' && choose.current ? (on) => choose.current?.(on ? null : place.key) : null);
        drawn.current.set(place.key, pin);
      }
      pin.update(place, place.key === selected);
    }
  });
  useEffect(() => {
    const all = drawn.current;
    return () => {
      for (const pin of all.values()) pin.remove();
      all.clear();
    };
  }, [live]);

  /* ---------- the view ---------- */

  const spots = JSON.stringify(places.map((pin) => [pin.point.lat, pin.point.lng]));
  useEffect(() => {
    if (!live || moved || selected) return;
    const box = boxAround((JSON.parse(spots) as [number, number][]).map(([lat, lng]) => ({ lat, lng })));
    if (box) live.map.fitBounds(box, 48);
  }, [live, moved, selected, spots]);

  const picked = places.find((pin) => pin.key === selected)?.point;
  const [lat, lng] = [picked?.lat, picked?.lng];
  useEffect(() => {
    if (!live || lat === undefined || lng === undefined) return;
    live.map.panTo({ lat, lng });
    if ((live.map.getZoom() ?? 0) < 14) live.map.setZoom(15);
  }, [lat, live, lng]);

  // The screen's day or night, read from the page around the map.
  const night = useRef<boolean | null>(null);
  useEffect(() => {
    if (!live || !host.current) return;
    const dark = getComputedStyle(host.current).colorScheme.includes('dark');
    if (dark === night.current) return;
    night.current = dark;
    live.map.setOptions({ styles: dark ? NIGHT : [] });
  });

  const google = state === 'google';
  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`} data-map={state}>
      {!google && children}
      <div ref={host} role="region" aria-label={title} aria-hidden={!google || undefined} inert={!google} className={`absolute inset-0 ${google ? '' : 'pointer-events-none opacity-0'}`} />
      {google && (moved || selected) && (
        <button
          type="button"
          onClick={() => {
            setMoved(false);
            onSelect?.(null);
          }}
          className="ee-map-all"
        >
          <Icon name="expand" size={15} /> Show all
        </button>
      )}
    </div>
  );
}

/* ---------- one pin ---------- */

type Pin = { update: (place: MapPin, on: boolean) => void; remove: () => void };
const GLIDE_MS = 1200;

/**
 * A pin drawn by us on Google's map, in the app's own colours. A van glides to
 * its next position instead of jumping. Google calls draw() on every zoom.
 */
function makePin({ maps, map }: Kept, first: Point, onTap: ((on: boolean) => void) | null): Pin {
  const element = document.createElement(onTap ? 'button' : 'div');
  if (element instanceof HTMLButtonElement) element.type = 'button';
  element.className = 'ee-pin';
  const dot = document.createElement('span');
  dot.className = 'ee-pin-dot';
  const tag = document.createElement('span');
  tag.className = 'ee-pin-tag';
  element.append(dot, tag);
  if (onTap)
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      onTap(element.hasAttribute('data-on'));
    });

  let at = first;
  let frame = 0;
  const overlay = new maps.OverlayView() as GOverlay & { onAdd: () => void; draw: () => void; onRemove: () => void };
  overlay.onAdd = () => overlay.getPanes()?.overlayMouseTarget.append(element);
  overlay.draw = () => {
    const spot = overlay.getProjection()?.fromLatLngToDivPixel(new maps.LatLng(at.lat, at.lng));
    if (spot) element.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
  };
  overlay.onRemove = () => element.remove();
  overlay.setMap(map);

  return {
    update(place, on) {
      element.dataset.kind = place.kind;
      element.dataset.tone = place.tone ?? 'info';
      element.toggleAttribute('data-on', on);
      element.toggleAttribute('data-over', Boolean(place.over));
      element.setAttribute('aria-label', place.says);
      if (onTap) element.setAttribute('aria-pressed', String(on));
      else element.setAttribute('role', 'img');
      tag.textContent = place.label;
      const [from, to] = [at, place.point];
      if (from.lat === to.lat && from.lng === to.lng) return;
      cancelAnimationFrame(frame);
      // A jump across town is a new trip, not a drive.
      const far = Math.abs(from.lat - to.lat) + Math.abs(from.lng - to.lng) > 0.03;
      if (far || document.visibilityState === 'hidden' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        at = to;
        overlay.draw();
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - start) / GLIDE_MS));
        const ease = t * (2 - t);
        at = t === 1 ? to : { lat: from.lat + (to.lat - from.lat) * ease, lng: from.lng + (to.lng - from.lng) * ease };
        overlay.draw();
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
    remove() {
      cancelAnimationFrame(frame);
      overlay.setMap(null);
    },
  };
}
