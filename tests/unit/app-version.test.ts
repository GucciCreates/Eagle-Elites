import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const oldest = JSON.parse(read('public/app-version.json'));

// Asking for a version that isn't even built yet would lock every student out of the app.
it('never asks for an Android version newer than ours', () => {
  const ours = Number(read('mobile/android/app/build.gradle').match(/versionCode (\d+)/)![1]);
  expect(Number.isInteger(oldest.android.oldest)).toBe(true);
  expect(oldest.android.oldest).toBeLessThanOrEqual(ours);
});

it('never asks for an iPhone version newer than ours', () => {
  const builds = [...read('mobile/ios/App/App.xcodeproj/project.pbxproj').matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map((found) => Number(found[1]));
  expect(Number.isInteger(oldest.ios.oldest)).toBe(true);
  expect(oldest.ios.oldest).toBeLessThanOrEqual(Math.min(...builds));
});
