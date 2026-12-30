export const WEBSITE = 'https://portal.eagleselitepk.com';
export const LOGIN = '/auth/login';
export const HOME = '/dashboard';
export const NOT_A_STUDENT = '/not-a-student';

/** The website's pages that are inside the app. Any other address opens the website. */
export const PATHS = [
  LOGIN, '/auth/signup', '/auth/reset-password',
  '/onboarding/profile', '/onboarding/photos', '/onboarding/pending',
  HOME, NOT_A_STUDENT,
] as const;
export type Path = (typeof PATHS)[number];

export const inApp = (path: string): path is Path => (PATHS as readonly string[]).includes(path);
