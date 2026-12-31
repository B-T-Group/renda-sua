// Preferred pickup and delivery dates are calendar dates (YYYY-MM-DD).
// Format them in UTC so time zones west of UTC do not show the previous day.
export function formatCheckoutReviewDate(
  value: string,
  language?: string
): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Date(value).toLocaleDateString(language || undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(dateOnly ? { timeZone: 'UTC' } : {}),
  });
}
