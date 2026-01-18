/**
 * Camera-specific parsing utilities
 */

/** Camera type indicators */
export const CAMERA_INDICATORS = [
  'body',
  'camera',
  'dslr',
  'mirrorless',
  'slr',
  'compact',
  'point and shoot',
  'rangefinder',
  'medium format',
  'full frame',
  'aps-c',
  'crop',
];

/** Known camera model patterns by brand */
export const CAMERA_MODELS: Record<string, RegExp[]> = {
  canon: [
    /\beos\s*r\d*\b/i,           // EOS R, R5, R6, R7, R8, R10, etc.
    /\beos\s*\d+d?\b/i,          // EOS 5D, 6D, 7D, 80D, 90D, etc.
    /\beos\s*m\d*\b/i,           // EOS M, M50, M6, etc.
    /\bpowershot\b/i,
    /\b\d{3,4}d\b/i,             // 700D, 1300D, etc.
  ],
  nikon: [
    /\bz\s*\d+\b/i,              // Z5, Z6, Z7, Z8, Z9, Zf
    /\bd\s*\d{1,4}\b/i,          // D850, D780, D7500, etc.
    /\bzf\b/i,                    // Zf
    /\bcoolpix\b/i,
  ],
  sony: [
    /\ba\d{1,4}\b/i,             // A7, A7R, A9, A6000, etc.
    /\balpha\s*\d+\b/i,          // Alpha 7, etc.
    /\bilce\b/i,
    /\brx\d+\b/i,                // RX100, RX1, etc.
    /\bzv-?\d*\b/i,              // ZV-1, ZV-E10, etc.
  ],
  fujifilm: [
    /\bx-?\w+\d*\b/i,            // X-T5, X-H2, X-S20, X100V, etc.
    /\bgfx\s*\d+\b/i,            // GFX 100, GFX 50S, etc.
  ],
  panasonic: [
    /\blumix\s*\w+\d*\b/i,       // Lumix S5, GH6, G9, etc.
    /\bgh\d+\b/i,                // GH5, GH6
    /\bs\d+\b/i,                  // S5, S1
    /\bg\d+\b/i,                  // G9, G100
  ],
  olympus: [
    /\bom-?\d+\b/i,              // OM-1, OM-5
    /\be-?\w+\d*\b/i,            // E-M1, E-P7, etc.
    /\bpen\b/i,
  ],
  leica: [
    /\bm\d+\b/i,                 // M10, M11
    /\bsl\d*\b/i,                // SL, SL2
    /\bq\d*\b/i,                 // Q, Q2, Q3
    /\bcl\b/i,
  ],
  hasselblad: [
    /\bx\d+d\b/i,                // X1D, X2D
    /\b907x\b/i,
    /\bcfv\b/i,
  ],
  pentax: [
    /\bk-?\d+\b/i,               // K-1, K-3, K-70
  ],
};

/**
 * Extract camera model from product name
 */
export function extractCameraModel(name: string, brand: string | null): string | null {
  if (!brand) return null;
  
  const patterns = CAMERA_MODELS[brand];
  if (!patterns) return null;
  
  for (const pattern of patterns) {
    const match = name.match(pattern);
    if (match) {
      return match[0].toLowerCase().replace(/\s+/g, ' ').trim();
    }
  }
  
  return null;
}

/**
 * Determine if a product name looks like a camera body
 */
export function isCamera(name: string): boolean {
  const lowerName = name.toLowerCase();
  
  // Check for camera indicators
  for (const indicator of CAMERA_INDICATORS) {
    if (lowerName.includes(indicator)) {
      return true;
    }
  }
  
  // Check for known camera model patterns
  for (const patterns of Object.values(CAMERA_MODELS)) {
    for (const pattern of patterns) {
      if (pattern.test(lowerName)) {
        // Make sure it's not a lens for that camera
        if (!/\bmm\b/.test(lowerName) && !/f\/?[\d.]+/.test(lowerName)) {
          return true;
        }
      }
    }
  }
  
  return false;
}

/**
 * Extract camera features
 */
export function extractCameraFeatures(name: string): string[] {
  const features: string[] = [];
  const lowerName = name.toLowerCase();
  
  // Sensor type
  if (/full[- ]?frame/i.test(lowerName)) features.push('full-frame');
  if (/aps-?c/i.test(lowerName)) features.push('aps-c');
  if (/micro four thirds|mft|m4\/3/i.test(lowerName)) features.push('mft');
  if (/medium format/i.test(lowerName)) features.push('medium-format');
  
  // Camera type
  if (/mirrorless/i.test(lowerName)) features.push('mirrorless');
  if (/\bdslr\b/i.test(lowerName)) features.push('dslr');
  if (/rangefinder/i.test(lowerName)) features.push('rangefinder');
  
  // Video features
  if (/\b4k\b/i.test(lowerName)) features.push('4k');
  if (/\b8k\b/i.test(lowerName)) features.push('8k');
  
  // Body type
  if (/body only|body/i.test(lowerName)) features.push('body-only');
  if (/\bkit\b/i.test(lowerName)) features.push('kit');
  
  return features;
}
