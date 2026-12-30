/** People without an email still need an account. Nobody can receive mail at this address. */
const NO_LOGIN = '@no-login.invalid';
export const placeholderEmail = (id: string) => `${id}${NO_LOGIN}`;
export const isPlaceholderEmail = (email: string | null | undefined) => Boolean(email?.toLowerCase().endsWith(NO_LOGIN));
/** An email fit to show: empty for someone who has none yet. */
export const shownEmail = (email: string | null | undefined) => (isPlaceholderEmail(email) ? '' : (email ?? ''));
