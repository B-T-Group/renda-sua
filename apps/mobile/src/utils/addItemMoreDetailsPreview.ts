/**
 * Preview line for the collapsed "More details" row on the add-item review card.
 * Shows what is already filled (brand, condition, description) so the merchant
 * can check it without opening the section; falls back to the placeholder
 * ("Brand, description, condition") when neither brand nor description is filled.
 */

export interface MoreDetailsPreviewInput {
  brandName?: string | null;
  description?: string | null;
  isUsed?: boolean;
  conditionNew: string;
  conditionUsed: string;
  placeholder: string;
}

export const MORE_DETAILS_SEPARATOR = ' · ';

export function buildMoreDetailsPreview({
  brandName,
  description,
  isUsed,
  conditionNew,
  conditionUsed,
  placeholder,
}: MoreDetailsPreviewInput): { text: string; isPlaceholder: boolean } {
  const brand = (brandName ?? '').trim().replace(/\s+/g, ' ');
  const desc = (description ?? '').trim().replace(/\s+/g, ' ');
  if (!brand && !desc) return { text: placeholder, isPlaceholder: true };
  const parts = [brand, isUsed ? conditionUsed : conditionNew, desc].filter(
    (part) => !!part
  );
  return { text: parts.join(MORE_DETAILS_SEPARATOR), isPlaceholder: false };
}
