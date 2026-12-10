/** The distinct, non-empty values in a list, sorted A–Z: for filter dropdowns. */
export const uniqueOptions = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b));
