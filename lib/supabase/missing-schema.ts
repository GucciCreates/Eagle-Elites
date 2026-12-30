/** True when a table or column from a newer database update isn't there yet. */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code ?? '') || /does not exist|schema cache/i.test(error.message ?? '');
}
