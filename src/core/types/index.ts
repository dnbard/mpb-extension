/**
 * Core Type Definitions for MPB Price Tracker
 */

// Product Types
export type ProductType = 'lens' | 'camera' | 'accessory';

// ============================================
// MPB Search API Response Types
// ============================================

/** Raw field value wrapper from MPB API */
export interface MPBFieldValue<T> {
  values: T[];
}

/** Raw product result from MPB search API */
export interface MPBRawProductResult {
  model_available_new: MPBFieldValue<'True' | 'False'>;
  model_description: MPBFieldValue<string>;
  model_id: MPBFieldValue<string>;
  model_images: MPBFieldValue<string>;
  model_name: MPBFieldValue<string>;
  model_url_segment: MPBFieldValue<string>;
  'product_price.count': MPBFieldValue<string>;
  'product_price.maximum': MPBFieldValue<string>;
  'product_price.minimum': MPBFieldValue<string>;
}

/** Raw MPB search API response */
export interface MPBSearchAPIResponse {
  facets: unknown;
  result_count: number;
  spellcheck: unknown;
  total_results: number;
  results: MPBRawProductResult[];
}

/** Parsed/normalized product from MPB search */
export interface MPBParsedProduct {
  modelId: string;
  name: string;
  description: string;
  urlSegment: string;
  images: string[];
  availableNew: boolean;
  priceCount: number;
  priceMin: number; // In currency units (e.g., EUR), not cents
  priceMax: number; // In currency units (e.g., EUR), not cents
}

/** Parsed search results */
export interface MPBParsedSearchResults {
  totalResults: number;
  resultCount: number;
  products: MPBParsedProduct[];
}

// Normalized product structure for comparison
export interface NormalizedProduct {
  type: ProductType;
  brand: string;
  mount: string;
  model: string;
  focalLength: {
    min: number;
    max: number;
  } | null;
  aperture: {
    min: number;
    max: number;
  } | null;
  features: string[];
  originalName: string;
}

// Price entry for a product
export interface PriceEntry {
  price: number;
  currency: string;
  condition: string;
  region: string;
  timestamp: number;
  url: string;
}

// Stored product with all associated data
export interface StoredProduct {
  id: string;
  normalizedData: NormalizedProduct;
  prices: PriceEntry[];
  lastUpdated: number;
  sourceUrl: string;
}

// Match result from fuzzy matching
export interface MatchResult {
  confidence: number;
  matchedAttributes: string[];
  product: StoredProduct;
}

// MPB Product condition grades
export type ConditionGrade = 
  | 'Like New'
  | 'Excellent'
  | 'Good'
  | 'Well Used'
  | 'Heavily Used';

// Extension settings
export interface ExtensionSettings {
  enabled: boolean;
  confidenceThreshold: number;
  enabledSites: {
    mpb: boolean;
    ebay: boolean;
    amazon: boolean;
  };
  preferredRegion: string;
  displayPreferences: {
    showBadge: boolean;
    showTooltip: boolean;
  };
}

// Default settings
export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  confidenceThreshold: 70,
  enabledSites: {
    mpb: true,
    ebay: true,
    amazon: false,
  },
  preferredRegion: 'uk',
  displayPreferences: {
    showBadge: true,
    showTooltip: true,
  },
};
