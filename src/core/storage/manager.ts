/**
 * Storage Manager
 * Handles product persistence using chrome.storage.local
 */

import type { StoredProduct, NormalizedProduct, PriceEntry } from '@/core/types';
import { generateSearchKey, generateSearchText } from '@/core/normalizer';
import { quickFilter } from '@/core/matcher/fuzzy-matcher';

/** Storage keys */
const STORAGE_KEYS = {
  products: 'mpb_products',
  index: 'mpb_product_index',
  lastSync: 'mpb_last_sync',
  stats: 'mpb_stats',
};

/** Product index for fast lookups */
interface ProductIndex {
  bySearchKey: Record<string, string[]>; // searchKey -> productIds
  byBrand: Record<string, string[]>;      // brand -> productIds
  byType: Record<string, string[]>;       // type -> productIds
}

/** Statistics about stored data */
export interface StorageStats {
  totalProducts: number;
  byType: Record<string, number>;
  byBrand: Record<string, number>;
  lastUpdated: number;
}

/**
 * Generate a unique ID for a product
 */
function generateProductId(normalized: NormalizedProduct): string {
  // Create a deterministic ID based on key attributes
  const parts = [
    normalized.type,
    normalized.brand,
    normalized.mount,
    normalized.model,
    normalized.focalLength?.min,
    normalized.focalLength?.max,
    normalized.aperture?.min,
    normalized.aperture?.max,
  ].filter(Boolean);
  
  // Simple hash function
  const str = parts.join('|').toLowerCase();
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  
  return `mpb_${Math.abs(hash).toString(36)}`;
}

/**
 * Get all stored products
 */
export async function getAllProducts(): Promise<StoredProduct[]> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.products);
  return result[STORAGE_KEYS.products] || [];
}

/**
 * Get product index
 */
async function getIndex(): Promise<ProductIndex> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.index);
  return result[STORAGE_KEYS.index] || {
    bySearchKey: {},
    byBrand: {},
    byType: {},
  };
}

/**
 * Save product index
 */
async function saveIndex(index: ProductIndex): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.index]: index });
}

/**
 * Get products by IDs
 */
export async function getProductsByIds(ids: string[]): Promise<StoredProduct[]> {
  const allProducts = await getAllProducts();
  const idSet = new Set(ids);
  return allProducts.filter(p => idSet.has(p.id));
}

/**
 * Find products by brand
 */
export async function getProductsByBrand(brand: string): Promise<StoredProduct[]> {
  const index = await getIndex();
  const ids = index.byBrand[brand.toLowerCase()] || [];
  return getProductsByIds(ids);
}

/**
 * Find products by type
 */
export async function getProductsByType(type: string): Promise<StoredProduct[]> {
  const index = await getIndex();
  const ids = index.byType[type] || [];
  return getProductsByIds(ids);
}

/**
 * Find potential matches using index (fast pre-filter)
 */
export async function findPotentialMatches(
  query: NormalizedProduct
): Promise<StoredProduct[]> {
  const index = await getIndex();
  const searchKey = generateSearchKey(query);
  
  // Try exact search key match first
  let candidateIds = index.bySearchKey[searchKey] || [];
  
  // If no exact matches, fall back to brand + type
  if (candidateIds.length === 0 && query.brand) {
    const brandIds = new Set(index.byBrand[query.brand.toLowerCase()] || []);
    const typeIds = new Set(index.byType[query.type] || []);
    
    // Intersection of brand and type
    candidateIds = [...brandIds].filter(id => typeIds.has(id));
  }
  
  // If still no matches, get all of same type
  if (candidateIds.length === 0) {
    candidateIds = index.byType[query.type] || [];
  }
  
  const candidates = await getProductsByIds(candidateIds);
  
  // Apply quick filter for additional pruning
  return candidates.filter(c => quickFilter(query, c.normalizedData));
}

/**
 * Save or update a product
 */
export async function saveProduct(
  normalized: NormalizedProduct,
  priceEntry: PriceEntry,
  sourceUrl: string
): Promise<StoredProduct> {
  const products = await getAllProducts();
  const index = await getIndex();
  
  const productId = generateProductId(normalized);
  const searchKey = generateSearchKey(normalized);
  const existingIndex = products.findIndex(p => p.id === productId);
  
  let product: StoredProduct;
  
  if (existingIndex >= 0) {
    // Update existing product
    product = products[existingIndex];
    
    // Add new price entry if different from last one
    const lastPrice = product.prices[product.prices.length - 1];
    if (!lastPrice || 
        lastPrice.price !== priceEntry.price || 
        lastPrice.condition !== priceEntry.condition ||
        lastPrice.region !== priceEntry.region) {
      product.prices.push(priceEntry);
    }
    
    product.lastUpdated = Date.now();
    products[existingIndex] = product;
  } else {
    // Create new product
    product = {
      id: productId,
      normalizedData: normalized,
      prices: [priceEntry],
      lastUpdated: Date.now(),
      sourceUrl,
    };
    products.push(product);
    
    // Update index
    if (!index.bySearchKey[searchKey]) {
      index.bySearchKey[searchKey] = [];
    }
    if (!index.bySearchKey[searchKey].includes(productId)) {
      index.bySearchKey[searchKey].push(productId);
    }
    
    const brand = normalized.brand.toLowerCase();
    if (brand) {
      if (!index.byBrand[brand]) {
        index.byBrand[brand] = [];
      }
      if (!index.byBrand[brand].includes(productId)) {
        index.byBrand[brand].push(productId);
      }
    }
    
    if (!index.byType[normalized.type]) {
      index.byType[normalized.type] = [];
    }
    if (!index.byType[normalized.type].includes(productId)) {
      index.byType[normalized.type].push(productId);
    }
  }
  
  // Save to storage
  await chrome.storage.local.set({ [STORAGE_KEYS.products]: products });
  await saveIndex(index);
  await updateStats();
  
  return product;
}

/**
 * Save multiple products in batch
 */
export async function saveProductsBatch(
  items: Array<{
    normalized: NormalizedProduct;
    priceEntry: PriceEntry;
    sourceUrl: string;
  }>
): Promise<StoredProduct[]> {
  const products = await getAllProducts();
  const index = await getIndex();
  const savedProducts: StoredProduct[] = [];
  
  for (const item of items) {
    const productId = generateProductId(item.normalized);
    const searchKey = generateSearchKey(item.normalized);
    const existingIndex = products.findIndex(p => p.id === productId);
    
    let product: StoredProduct;
    
    if (existingIndex >= 0) {
      product = products[existingIndex];
      const lastPrice = product.prices[product.prices.length - 1];
      if (!lastPrice || 
          lastPrice.price !== item.priceEntry.price || 
          lastPrice.condition !== item.priceEntry.condition ||
          lastPrice.region !== item.priceEntry.region) {
        product.prices.push(item.priceEntry);
      }
      product.lastUpdated = Date.now();
      products[existingIndex] = product;
    } else {
      product = {
        id: productId,
        normalizedData: item.normalized,
        prices: [item.priceEntry],
        lastUpdated: Date.now(),
        sourceUrl: item.sourceUrl,
      };
      products.push(product);
      
      // Update index
      if (!index.bySearchKey[searchKey]) {
        index.bySearchKey[searchKey] = [];
      }
      if (!index.bySearchKey[searchKey].includes(productId)) {
        index.bySearchKey[searchKey].push(productId);
      }
      
      const brand = item.normalized.brand.toLowerCase();
      if (brand) {
        if (!index.byBrand[brand]) {
          index.byBrand[brand] = [];
        }
        if (!index.byBrand[brand].includes(productId)) {
          index.byBrand[brand].push(productId);
        }
      }
      
      if (!index.byType[item.normalized.type]) {
        index.byType[item.normalized.type] = [];
      }
      if (!index.byType[item.normalized.type].includes(productId)) {
        index.byType[item.normalized.type].push(productId);
      }
    }
    
    savedProducts.push(product);
  }
  
  // Batch save to storage
  await chrome.storage.local.set({ [STORAGE_KEYS.products]: products });
  await saveIndex(index);
  await updateStats();
  
  return savedProducts;
}

/**
 * Update storage statistics
 */
async function updateStats(): Promise<void> {
  const products = await getAllProducts();
  
  const stats: StorageStats = {
    totalProducts: products.length,
    byType: {},
    byBrand: {},
    lastUpdated: Date.now(),
  };
  
  for (const product of products) {
    const { type, brand } = product.normalizedData;
    
    stats.byType[type] = (stats.byType[type] || 0) + 1;
    
    if (brand) {
      stats.byBrand[brand] = (stats.byBrand[brand] || 0) + 1;
    }
  }
  
  await chrome.storage.local.set({ [STORAGE_KEYS.stats]: stats });
}

/**
 * Get storage statistics
 */
export async function getStats(): Promise<StorageStats> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.stats);
  return result[STORAGE_KEYS.stats] || {
    totalProducts: 0,
    byType: {},
    byBrand: {},
    lastUpdated: 0,
  };
}

/**
 * Clear all stored data
 */
export async function clearAllData(): Promise<void> {
  await chrome.storage.local.remove([
    STORAGE_KEYS.products,
    STORAGE_KEYS.index,
    STORAGE_KEYS.stats,
  ]);
}

/**
 * Export all data as JSON
 */
export async function exportData(): Promise<string> {
  const products = await getAllProducts();
  const stats = await getStats();
  
  return JSON.stringify({
    version: 1,
    exportedAt: new Date().toISOString(),
    stats,
    products,
  }, null, 2);
}

/**
 * Import data from JSON
 */
export async function importData(jsonString: string): Promise<number> {
  const data = JSON.parse(jsonString);
  
  if (!data.products || !Array.isArray(data.products)) {
    throw new Error('Invalid import data: missing products array');
  }
  
  // Clear existing data
  await clearAllData();
  
  // Rebuild index from imported products
  const index: ProductIndex = {
    bySearchKey: {},
    byBrand: {},
    byType: {},
  };
  
  for (const product of data.products) {
    const searchKey = generateSearchKey(product.normalizedData);
    
    if (!index.bySearchKey[searchKey]) {
      index.bySearchKey[searchKey] = [];
    }
    index.bySearchKey[searchKey].push(product.id);
    
    const brand = product.normalizedData.brand?.toLowerCase();
    if (brand) {
      if (!index.byBrand[brand]) {
        index.byBrand[brand] = [];
      }
      index.byBrand[brand].push(product.id);
    }
    
    const type = product.normalizedData.type;
    if (!index.byType[type]) {
      index.byType[type] = [];
    }
    index.byType[type].push(product.id);
  }
  
  // Save imported data
  await chrome.storage.local.set({
    [STORAGE_KEYS.products]: data.products,
    [STORAGE_KEYS.index]: index,
  });
  
  await updateStats();
  
  return data.products.length;
}
