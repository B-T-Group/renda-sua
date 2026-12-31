/** Normalize typing, paste and autofill for a single hidden code input. */
function extractCode(raw: string, length: number): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length <= length) return digits;
  const groups = (raw.match(/\d+/g) ?? []).filter((g) => g.length === length);
  return groups.length === 1 ? groups[0] : digits.slice(0, length);
}

export function normalizeOtpChange(
  previous: string,
  raw: string,
  length: number
): string {
  const digits = raw.replace(/\D/g, '');

  // A full code pasted or autofilled after (or before) existing digits replaces them.
  if (previous && raw.length > previous.length + 1) {
    let start = 0;
    while (
      start < previous.length &&
      start < raw.length &&
      previous[start] === raw[start]
    ) {
      start++;
    }
    let end = 0;
    while (
      end < previous.length - start &&
      end < raw.length - start &&
      previous[previous.length - 1 - end] === raw[raw.length - 1 - end]
    ) {
      end++;
    }
    const inserted = raw.slice(start, raw.length - end);
    const insertedDigits = inserted.replace(/\D/g, '');
    if (insertedDigits.length >= length) return extractCode(inserted, length);
  }

  if (digits.length <= length) return digits;
  if (!previous) return extractCode(raw, length);
  return digits.slice(0, length);
}

export function normalizePastedOtp(
  previous: string,
  pasted: string,
  length: number
): string {
  const digits = extractCode(pasted, length);
  if (!digits) return previous;
  if (digits.length >= length || !previous) return digits;
  return (previous + digits).slice(0, length);
}
