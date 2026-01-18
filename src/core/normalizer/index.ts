/**
 * Product Name Normalizer
 * Parses product names into structured format for comparison
 */

import type { NormalizedProduct, ProductType } from '@/core/types';
import { detectBrand, detectMount } from './brands';
import { extractFocalLength, extractAperture, extractFeatures, isLens } from './lenses';
import { extractCameraModel, isCamera, extractCameraFeatures } from './cameras';

export { detectBrand, detectMount } from './brands';
export { extractFocalLength, extractAperture, extractFeatures, isLens } from './lenses';
export { extractCameraModel, isCamera, extractCameraFeatures } from './cameras';

/**
 * Determine product type from name
 */
export function detectProductType(name: string): ProductType {
  // Check for lens first (more specific patterns)
  if (isLens(name)) {
    return 'lens';
  }
  
  // Check for camera
  if (isCamera(name)) {
    return 'camera';
  }
  
  // Default to accessory
  return 'accessory';
}

/**
 * Normalize a product name into structured format
 */
export function normalizeProductName(name: string): NormalizedProduct {
  const type = detectProductType(name);
  const brand = detectBrand(name);
  const mount = detectMount(name, brand);
  
  let model = '';
  let focalLength: NormalizedProduct['focalLength'] = null;
  let aperture: NormalizedProduct['aperture'] = null;
  let features: string[] = [];
  
  if (type === 'lens') {
    focalLength = extractFocalLength(name);
    aperture = extractAperture(name);
    features = extractFeatures(name);
    
    // For lenses, model is typically the focal length + aperture combo
    if (focalLength && aperture) {
      const flStr = focalLength.min === focalLength.max 
        ? `${focalLength.min}mm` 
        : `${focalLength.min}-${focalLength.max}mm`;
      const apStr = aperture.min === aperture.max
        ? `f/${aperture.min}`
        : `f/${aperture.min}-${aperture.max}`;
      model = `${flStr} ${apStr}`;
    }
  } else if (type === 'camera') {
    model = extractCameraModel(name, brand) || '';
    features = extractCameraFeatures(name);
  }
  
  return {
    type,
    brand: brand || '',
    mount: mount || '',
    model,
    focalLength,
    aperture,
    features,
    originalName: name,
  };
}

/**
 * Generate a search key for quick lookups
 * Format: type:brand:focalLength OR type:brand:model
 */
export function generateSearchKey(normalized: NormalizedProduct): string {
  const parts = [normalized.type, normalized.brand];
  
  if (normalized.type === 'lens' && normalized.focalLength) {
    parts.push(`${normalized.focalLength.min}-${normalized.focalLength.max}`);
  } else if (normalized.model) {
    parts.push(normalized.model.replace(/\s+/g, '_'));
  }
  
  return parts.filter(Boolean).join(':').toLowerCase();
}

/**
 * Create a text representation for full-text search
 */
export function generateSearchText(normalized: NormalizedProduct): string {
  const parts = [
    normalized.originalName,
    normalized.brand,
    normalized.mount,
    normalized.model,
    ...normalized.features,
  ];
  
  return parts.filter(Boolean).join(' ').toLowerCase();
}
