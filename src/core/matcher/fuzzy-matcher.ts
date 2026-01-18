/**
 * Fuzzy Matcher
 * Compares normalized products and returns confidence scores
 */

import type { NormalizedProduct, StoredProduct, MatchResult } from '@/core/types';

/** Feature synonyms - features that are functionally equivalent */
const FEATURE_SYNONYMS: Record<string, string[]> = {
  stabilized: ['stabilized', 'is', 'vr', 'oss', 'ois', 'os', 'vc'],
  stm: ['stm', 'stepping motor'],
  usm: ['usm', 'ultrasonic'],
  'af-s': ['af-s', 'silent wave'],
  hsm: ['hsm', 'hyper sonic'],
  macro: ['macro', 'micro'],
};

/** Weight configuration for different matching criteria */
const WEIGHTS = {
  brand: 25,
  type: 10,
  mount: 10,
  focalLength: 25,
  aperture: 15,
  features: 10,
  stringSimilarity: 5,
};

/**
 * Calculate Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];
  
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }
  
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  
  return matrix[b.length][a.length];
}

/**
 * Calculate string similarity (0-1)
 */
function stringSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  
  const distance = levenshteinDistance(a.toLowerCase(), b.toLowerCase());
  return 1 - distance / maxLen;
}

/**
 * Check if two focal lengths match (with tolerance)
 */
function focalLengthsMatch(
  a: NormalizedProduct['focalLength'],
  b: NormalizedProduct['focalLength'],
  tolerance = 2
): boolean {
  if (!a || !b) return a === b; // Both null = match
  
  return (
    Math.abs(a.min - b.min) <= tolerance &&
    Math.abs(a.max - b.max) <= tolerance
  );
}

/**
 * Check if two apertures match (with tolerance)
 */
function aperturesMatch(
  a: NormalizedProduct['aperture'],
  b: NormalizedProduct['aperture'],
  tolerance = 0.1
): boolean {
  if (!a || !b) return a === b;
  
  return (
    Math.abs(a.min - b.min) <= tolerance &&
    Math.abs(a.max - b.max) <= tolerance
  );
}

/**
 * Normalize a feature to its canonical form
 */
function normalizeFeature(feature: string): string {
  const lower = feature.toLowerCase();
  
  for (const [canonical, synonyms] of Object.entries(FEATURE_SYNONYMS)) {
    if (synonyms.includes(lower)) {
      return canonical;
    }
  }
  
  return lower;
}

/**
 * Calculate feature overlap score (0-1)
 */
function featureOverlap(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  if (a.length === 0 || b.length === 0) return 0.5; // Partial match if one has no features
  
  const normalizedA = new Set(a.map(normalizeFeature));
  const normalizedB = new Set(b.map(normalizeFeature));
  
  let matches = 0;
  for (const feature of normalizedA) {
    if (normalizedB.has(feature)) {
      matches++;
    }
  }
  
  // Jaccard similarity
  const union = new Set([...normalizedA, ...normalizedB]).size;
  return matches / union;
}

/**
 * Compare two normalized products and calculate match confidence
 */
export function compareProducts(
  query: NormalizedProduct,
  candidate: NormalizedProduct
): { confidence: number; matchedAttributes: string[] } {
  let score = 0;
  const matchedAttributes: string[] = [];
  
  // Type must match
  if (query.type !== candidate.type) {
    return { confidence: 0, matchedAttributes: [] };
  }
  score += WEIGHTS.type;
  matchedAttributes.push('type');
  
  // Brand matching (required for high confidence)
  if (query.brand && candidate.brand) {
    if (query.brand.toLowerCase() === candidate.brand.toLowerCase()) {
      score += WEIGHTS.brand;
      matchedAttributes.push('brand');
    } else {
      // Brand mismatch is a strong negative signal
      return { confidence: Math.min(score, 20), matchedAttributes };
    }
  }
  
  // Mount matching
  if (query.mount && candidate.mount) {
    if (query.mount.toLowerCase() === candidate.mount.toLowerCase()) {
      score += WEIGHTS.mount;
      matchedAttributes.push('mount');
    }
  } else if (!query.mount && !candidate.mount) {
    // Both unknown - partial credit
    score += WEIGHTS.mount * 0.5;
  }
  
  // Focal length matching (for lenses)
  if (query.type === 'lens') {
    if (focalLengthsMatch(query.focalLength, candidate.focalLength)) {
      score += WEIGHTS.focalLength;
      matchedAttributes.push('focalLength');
    } else if (query.focalLength && candidate.focalLength) {
      // Partial credit for close focal lengths
      const minDiff = Math.abs(query.focalLength.min - candidate.focalLength.min);
      const maxDiff = Math.abs(query.focalLength.max - candidate.focalLength.max);
      const avgDiff = (minDiff + maxDiff) / 2;
      if (avgDiff <= 10) {
        score += WEIGHTS.focalLength * 0.5;
        matchedAttributes.push('focalLength~');
      }
    }
    
    // Aperture matching
    if (aperturesMatch(query.aperture, candidate.aperture)) {
      score += WEIGHTS.aperture;
      matchedAttributes.push('aperture');
    } else if (query.aperture && candidate.aperture) {
      // Partial credit for close apertures
      const minDiff = Math.abs(query.aperture.min - candidate.aperture.min);
      if (minDiff <= 0.5) {
        score += WEIGHTS.aperture * 0.5;
        matchedAttributes.push('aperture~');
      }
    }
  }
  
  // Model matching (for cameras)
  if (query.type === 'camera' && query.model && candidate.model) {
    const modelSimilarity = stringSimilarity(query.model, candidate.model);
    if (modelSimilarity > 0.9) {
      score += WEIGHTS.focalLength + WEIGHTS.aperture; // Use lens weights for model
      matchedAttributes.push('model');
    } else if (modelSimilarity > 0.7) {
      score += (WEIGHTS.focalLength + WEIGHTS.aperture) * 0.5;
      matchedAttributes.push('model~');
    }
  }
  
  // Feature matching
  const featureScore = featureOverlap(query.features, candidate.features);
  score += WEIGHTS.features * featureScore;
  if (featureScore > 0.5) {
    matchedAttributes.push('features');
  }
  
  // String similarity fallback on original names
  const nameSimilarity = stringSimilarity(
    query.originalName,
    candidate.originalName
  );
  score += WEIGHTS.stringSimilarity * nameSimilarity;
  if (nameSimilarity > 0.7) {
    matchedAttributes.push('name~');
  }
  
  // Normalize to 0-100
  const maxScore = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  const confidence = Math.round((score / maxScore) * 100);
  
  return { confidence, matchedAttributes };
}

/**
 * Find best matches for a query product from a list of stored products
 */
export function findMatches(
  query: NormalizedProduct,
  candidates: StoredProduct[],
  minConfidence = 50
): MatchResult[] {
  const results: MatchResult[] = [];
  
  for (const candidate of candidates) {
    const { confidence, matchedAttributes } = compareProducts(
      query,
      candidate.normalizedData
    );
    
    if (confidence >= minConfidence) {
      results.push({
        confidence,
        matchedAttributes,
        product: candidate,
      });
    }
  }
  
  // Sort by confidence descending
  results.sort((a, b) => b.confidence - a.confidence);
  
  return results;
}

/**
 * Quick pre-filter to reduce comparison candidates
 * Returns true if products are potentially similar
 */
export function quickFilter(
  query: NormalizedProduct,
  candidate: NormalizedProduct
): boolean {
  // Must be same type
  if (query.type !== candidate.type) return false;
  
  // Must be same brand (if known)
  if (query.brand && candidate.brand) {
    if (query.brand.toLowerCase() !== candidate.brand.toLowerCase()) {
      return false;
    }
  }
  
  // For lenses, focal length must be in range
  if (query.type === 'lens' && query.focalLength && candidate.focalLength) {
    const minDiff = Math.abs(query.focalLength.min - candidate.focalLength.min);
    if (minDiff > 20) return false;
  }
  
  return true;
}
