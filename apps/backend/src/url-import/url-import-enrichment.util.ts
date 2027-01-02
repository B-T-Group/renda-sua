import { HttpException, HttpStatus } from '@nestjs/common';
import type { ImageItemSuggestionResult } from '../ai/ai.service';
import { normalizeWeightUnit, type WeightUnit } from '../common/weight-units';
import { mapCategoryHint } from './dedupe-and-normalize.util';
import type {
  CategoryTreeNode,
  UrlImportCandidate,
  UrlImportEditableField,
} from './url-import.types';

export const URL_IMPORT_ENRICH_CONCURRENCY = 4;
// Larger selections use more workers to finish within the same 60-second request.
export const URL_IMPORT_ENRICH_LARGE_CONCURRENCY = 8;
export const URL_IMPORT_ENRICH_LARGE_THRESHOLD = 20;
export const URL_IMPORT_ENRICH_ITEM_TIMEOUT_MS = 25_000;
export const URL_IMPORT_ENRICH_TOTAL_TIMEOUT_MS = 60_000;
export const URL_IMPORT_ENRICH_MAX_ATTEMPTS = 80;
export const URL_IMPORT_MIN_DESCRIPTION_LENGTH = 40;

export interface UrlImportMerchantEdits {
  description?: string;
  brand?: string | null;
  categoryName?: string;
  subCategoryName?: string;
  weight?: number | null;
  weightUnit?: string | null;
  dimensions?: string | null;
  color?: string | null;
  model?: string | null;
  isUsed?: boolean | null;
}

const PLACEHOLDERS = new Set([
  '',
  'null',
  'undefined',
  'unknown',
  'n/a',
  'na',
  'none',
  'not specified',
  'inconnu',
]);

export function cleanAiText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .split(String.fromCharCode(0))
    .join('')
    .replace(/[\uD800-\uDFFF]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (PLACEHOLDERS.has(cleaned.toLowerCase())) return null;
  return (
    cleaned
      .slice(0, max)
      .replace(/[\uD800-\uDFFF]/gu, '')
      .trim() || null
  );
}

export function normalizeProductWeight(
  weight: unknown,
  unit: unknown
): { weight: number; weightUnit: WeightUnit } | null {
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
    return null;
  }
  const normalizedUnit =
    typeof unit === 'string' ? normalizeWeightUnit(unit) : null;
  if (!normalizedUnit) return null;
  let value = Math.round(weight * 100) / 100;
  let finalUnit = normalizedUnit;
  if (value === 0 && normalizedUnit === 'kg') {
    value = Math.round(weight * 1000 * 100) / 100;
    finalUnit = 'g';
  }
  if (value <= 0 || value > 99_999_999.99) return null;
  return { weight: value, weightUnit: finalUnit };
}

export function needsGeneratedDescription(
  description: string | null | undefined,
  name: string
): boolean {
  const text = (description ?? '').trim();
  if (text.length < URL_IMPORT_MIN_DESCRIPTION_LENGTH) return true;
  const simplify = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const d = simplify(text);
  const n = simplify(name);
  if (!d || d === n) return true;
  // A description that only repeats the product title adds nothing for buyers.
  if (n && d.split(n).join('').replace(/ /g, '').length < 10) return true;
  return false;
}

function findPair(
  tree: CategoryTreeNode[],
  categoryName: unknown,
  subCategoryName: unknown
): { categoryName: string; subCategoryName: string } | null {
  if (typeof categoryName !== 'string' || typeof subCategoryName !== 'string') {
    return null;
  }
  const c = categoryName.trim().toLowerCase();
  const s = subCategoryName.trim().toLowerCase();
  if (!c || !s) return null;
  for (const category of tree) {
    if (category.name.trim().toLowerCase() !== c) continue;
    const sub = (category.item_sub_categories ?? []).find(
      (item) => item.name.trim().toLowerCase() === s
    );
    if (sub) return { categoryName: category.name, subCategoryName: sub.name };
  }
  return null;
}

export function resolveEnrichedCategory(
  candidate: UrlImportCandidate,
  suggestion: ImageItemSuggestionResult,
  tree: CategoryTreeNode[]
): { categoryName: string; subCategoryName: string } {
  const direct = findPair(
    tree,
    suggestion.categoryName,
    suggestion.subCategoryName
  );
  if (direct) return direct;

  // If the model named a valid category, accept an alternate only within it.
  for (const alternate of suggestion.subCategoryAlternates ?? []) {
    const pair = findPair(tree, suggestion.categoryName, alternate);
    if (pair) return pair;
  }

  const hinted = mapCategoryHint(candidate.categoryHint, tree);
  const validHint = findPair(tree, hinted.categoryName, hinted.subCategoryName);
  if (validHint) return validHint;
  return {
    categoryName: candidate.categoryName,
    subCategoryName: candidate.subCategoryName,
  };
}

function edited(
  candidate: UrlImportCandidate,
  field: UrlImportEditableField
): boolean {
  return candidate.merchantEditedFields?.includes(field) ?? false;
}

export function mergeProductSuggestion(
  candidate: UrlImportCandidate,
  suggestion: ImageItemSuggestionResult,
  tree: CategoryTreeNode[],
  language: 'en' | 'fr'
): UrlImportCandidate {
  const next: UrlImportCandidate = { ...candidate };

  if (!edited(candidate, 'category')) {
    const category = resolveEnrichedCategory(candidate, suggestion, tree);
    next.categoryName = category.categoryName;
    next.subCategoryName = category.subCategoryName;
  }

  const description = cleanAiText(suggestion.description, 1500);
  if (
    !edited(candidate, 'description') &&
    needsGeneratedDescription(candidate.description, candidate.name) &&
    description
  ) {
    next.description = description;
  }

  if (!edited(candidate, 'brand') && !candidate.brand?.trim()) {
    next.brand = cleanAiText(suggestion.brandName, 120);
  }

  if (!edited(candidate, 'weight') && candidate.weight == null) {
    const weight = normalizeProductWeight(
      suggestion.weight,
      suggestion.weightUnit
    );
    if (weight) {
      next.weight = weight.weight;
      next.weightUnit = weight.weightUnit;
    }
  }

  for (const [field, value, max] of [
    ['dimensions', suggestion.dimensions, 200],
    ['color', suggestion.color, 80],
    ['model', suggestion.model, 120],
  ] as const) {
    if (!edited(candidate, field) && !candidate[field]?.trim()) {
      const cleaned = cleanAiText(value, max);
      if (cleaned) next[field] = cleaned;
    }
  }

  if (
    !edited(candidate, 'isUsed') &&
    candidate.isUsed == null &&
    typeof suggestion.isUsed === 'boolean'
  ) {
    next.isUsed = suggestion.isUsed;
  }
  if (
    candidate.isSizeRequired == null &&
    typeof suggestion.isSizeRequired === 'boolean'
  ) {
    next.isSizeRequired = suggestion.isSizeRequired;
  }
  if (
    candidate.isFoodItem == null &&
    typeof suggestion.isFoodItem === 'boolean'
  ) {
    next.isFoodItem = suggestion.isFoodItem;
  }
  for (const field of [
    'isFragile',
    'isPerishable',
    'requiresSpecialHandling',
  ] as const) {
    if (candidate[field] == null && typeof suggestion[field] === 'boolean') {
      next[field] = suggestion[field];
    }
  }
  if (
    !candidate.barcodeValues?.length &&
    Array.isArray(suggestion.barcodeValues)
  ) {
    const barcodes = [
      ...new Set(
        suggestion.barcodeValues
          .filter((v): v is string => typeof v === 'string')
          .map((v) => v.replace(/\s+/g, ''))
          .filter((v) => /^\d{8,14}$/.test(v))
      ),
    ].slice(0, 5);
    if (barcodes.length) next.barcodeValues = barcodes;
  }

  next.enrichment = { status: 'enriched', language };
  return next;
}

function badRequest(message: string): never {
  throw new HttpException(
    { success: false, error: message },
    HttpStatus.BAD_REQUEST
  );
}

/** Validate and apply explicit merchant edits. Explicit edits always win. */
export function applyMerchantEdits(
  candidate: UrlImportCandidate,
  raw: unknown,
  tree: CategoryTreeNode[] | null
): UrlImportCandidate {
  if (raw == null) return candidate;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    badRequest('Invalid product edits.');
  }
  const edits = raw as Record<string, unknown>;
  const next: UrlImportCandidate = { ...candidate };
  const fields = new Set<UrlImportEditableField>(
    candidate.merchantEditedFields ?? []
  );
  const has = (key: string) =>
    Object.prototype.hasOwnProperty.call(edits, key) &&
    edits[key] !== undefined;

  const text = (key: string, max: number): string | null => {
    const value = edits[key];
    if (value === null) return null;
    if (typeof value !== 'string' || value.length > max) {
      badRequest(`Invalid ${key}.`);
    }
    return (value as string).trim() || null;
  };

  if (has('description')) {
    next.description = text('description', 1500) ?? '';
    fields.add('description');
  }
  if (has('brand')) {
    next.brand = text('brand', 120);
    fields.add('brand');
  }
  if (has('categoryName') || has('subCategoryName')) {
    const pair = tree
      ? findPair(tree, edits['categoryName'], edits['subCategoryName'])
      : null;
    if (!pair) badRequest('Invalid category or subcategory.');
    next.categoryName = pair!.categoryName;
    next.subCategoryName = pair!.subCategoryName;
    fields.add('category');
  }
  if (has('weight') || has('weightUnit')) {
    if (edits['weight'] === null || edits['weight'] === '') {
      next.weight = null;
      next.weightUnit = null;
    } else {
      const weight = normalizeProductWeight(
        edits['weight'] ?? candidate.weight,
        edits['weightUnit'] ?? candidate.weightUnit
      );
      if (!weight) badRequest('Invalid weight or weight unit.');
      next.weight = weight!.weight;
      next.weightUnit = weight!.weightUnit;
    }
    fields.add('weight');
  }
  for (const [field, max] of [
    ['dimensions', 200],
    ['color', 80],
    ['model', 120],
  ] as const) {
    if (has(field)) {
      next[field] = text(field, max);
      fields.add(field);
    }
  }
  if (has('isUsed')) {
    if (edits['isUsed'] !== null && typeof edits['isUsed'] !== 'boolean') {
      badRequest('Invalid isUsed.');
    }
    next.isUsed = edits['isUsed'] as boolean | null;
    fields.add('isUsed');
  }
  if (fields.size) next.merchantEditedFields = [...fields];
  return next;
}

export function hasMerchantProductEdits(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  return [
    'description',
    'brand',
    'categoryName',
    'subCategoryName',
    'weight',
    'weightUnit',
    'dimensions',
    'color',
    'model',
    'isUsed',
  ].some((key) => (raw as Record<string, unknown>)[key] !== undefined);
}
