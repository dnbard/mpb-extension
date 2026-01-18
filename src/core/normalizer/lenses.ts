/**
 * Lens-specific parsing utilities
 */

export interface FocalLength {
  min: number;
  max: number;
}

export interface Aperture {
  min: number;
  max: number;
}

/** Lens feature keywords and their normalized forms */
export const LENS_FEATURES: Record<string, string> = {
  // Image stabilization (various names)
  'is': 'stabilized',
  'vr': 'stabilized',
  'oss': 'stabilized',
  'ois': 'stabilized',
  'os': 'stabilized',
  'vc': 'stabilized',
  'mega o.i.s': 'stabilized',
  'power o.i.s': 'stabilized',
  'optical steady shot': 'stabilized',
  'vibration reduction': 'stabilized',
  'image stabilizer': 'stabilized',
  'stabilized': 'stabilized',
  
  // Autofocus motors
  'stm': 'stm',
  'usm': 'usm',
  'af-s': 'af-s',
  'af-p': 'af-p',
  'swd': 'swd',
  'hsm': 'hsm',
  'ssm': 'ssm',
  'sam': 'sam',
  'xsm': 'xsm',
  'linear motor': 'linear',
  'stepping motor': 'stm',
  
  // Lens types
  'macro': 'macro',
  'micro': 'macro',
  'fisheye': 'fisheye',
  'tilt-shift': 'tilt-shift',
  'ts-e': 'tilt-shift',
  'pc-e': 'tilt-shift',
  
  // Special coatings/features
  'l': 'l-series',
  'g': 'g-series',
  'gm': 'g-master',
  'g master': 'g-master',
  'art': 'art',
  'sport': 'sport',
  'contemporary': 'contemporary',
  'dn': 'dn',
  'dg': 'dg',
  'dc': 'dc',
  
  // Aperture characteristics
  'do': 'diffractive',
  'diffractive': 'diffractive',
  
  // Weather sealing
  'wr': 'weather-sealed',
  'weather sealed': 'weather-sealed',
  'weather-sealed': 'weather-sealed',
  
  // Extender/teleconverter
  'extender': 'extender',
  'teleconverter': 'extender',
  'tc': 'extender',
};

/** Patterns for extracting focal length */
const FOCAL_LENGTH_PATTERNS = [
  // 24-70mm, 24-70 mm, 24-70
  /(\d+)\s*[-–]\s*(\d+)\s*(?:mm)?/i,
  // 50mm, 50 mm, 50
  /(\d+)\s*(?:mm)/i,
  // Just number if nothing else matches (risky, use last)
  /\b(\d{2,3})\b/,
];

/** Patterns for extracting aperture */
const APERTURE_PATTERNS = [
  // f/2.8-4, f2.8-4, F/2.8-4
  /f\/?(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/i,
  // f/2.8, f2.8, F/2.8, f:2.8
  /f[\/:]\s*(\d+(?:\.\d+)?)/i,
  // 1:2.8, 1:2.8-4
  /1\s*:\s*(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?/i,
  // Just the aperture number after focal length (e.g., "50mm 1.8")
  /\d+\s*mm\s+(\d+(?:\.\d+)?)\b/i,
];

/**
 * Extract focal length from product name
 */
export function extractFocalLength(name: string): FocalLength | null {
  for (const pattern of FOCAL_LENGTH_PATTERNS) {
    const match = name.match(pattern);
    if (match) {
      const min = parseInt(match[1], 10);
      const max = match[2] ? parseInt(match[2], 10) : min;
      
      // Sanity check: focal lengths should be reasonable (1-2000mm)
      if (min >= 1 && min <= 2000 && max >= min && max <= 2000) {
        return { min, max };
      }
    }
  }
  
  return null;
}

/**
 * Extract aperture from product name
 */
export function extractAperture(name: string): Aperture | null {
  for (const pattern of APERTURE_PATTERNS) {
    const match = name.match(pattern);
    if (match) {
      const min = parseFloat(match[1]);
      const max = match[2] ? parseFloat(match[2]) : min;
      
      // Sanity check: apertures should be reasonable (0.7-64)
      if (min >= 0.7 && min <= 64 && max >= min && max <= 64) {
        return { min, max };
      }
    }
  }
  
  return null;
}

/**
 * Extract features from product name
 */
export function extractFeatures(name: string): string[] {
  const features = new Set<string>();
  const lowerName = name.toLowerCase();
  
  for (const [keyword, normalized] of Object.entries(LENS_FEATURES)) {
    // Match as whole word
    const regex = new RegExp(`\\b${keyword.replace(/[.\-]/g, '[.\\-]?')}\\b`, 'i');
    if (regex.test(lowerName)) {
      features.add(normalized);
    }
  }
  
  return Array.from(features);
}

/**
 * Determine if a product name looks like a lens
 */
export function isLens(name: string): boolean {
  const lowerName = name.toLowerCase();
  
  // Strong indicators
  if (/\bmm\b/.test(lowerName)) return true;
  if (/f\/?[\d.]+/.test(lowerName)) return true;
  if (/\blens\b/.test(lowerName)) return true;
  
  // Check for focal length pattern
  if (extractFocalLength(name)) return true;
  
  // Check for aperture pattern
  if (extractAperture(name)) return true;
  
  return false;
}
