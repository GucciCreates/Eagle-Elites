import { describe, expect, it } from 'vitest';
import { insideAnotherApp, openOutside } from '@/lib/auth/this-browser';

const CHROME = 'Mozilla/5.0 (Linux; Android 15; SM-A556E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

describe('browsers inside other apps', () => {
  it.each([`${CHROME} Instagram 402.0.0.0`, `${SAFARI} Instagram 402.0.0 (iPhone17,1)`, `${CHROME} [FB_IAB/FB4A;FBAV/540.0.0;]`, `${SAFARI} [FBAN/FBIOS;FBAV/540.0]`, `${CHROME} musical_ly_2023 BytedanceWebview`])('knows %s', (agent) => {
    expect(insideAnotherApp(agent)).toBe(true);
  });
  it('leaves Chrome and Safari alone', () => {
    expect(insideAnotherApp(CHROME)).toBe(false);
    expect(insideAnotherApp(SAFARI)).toBe(false);
  });
  it('has a way out on Android only', () => {
    const page = new URL('https://eagleselitepk.com/auth/signup');
    expect(openOutside(page, CHROME)).toBe('intent://eagleselitepk.com/auth/signup#Intent;scheme=https;end');
    expect(openOutside(page, SAFARI)).toBeNull();
  });
});
