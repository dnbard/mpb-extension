/**
 * Content Bridge Script (ISOLATED world)
 * Bridges events from MAIN world content script to Chrome extension APIs
 * 
 * This script runs in the ISOLATED world and has access to chrome.* APIs
 * It listens for custom events from the MAIN world script and processes them
 */

import { detectMPBRegion } from '@/utils/region';
import { normalizeProductName } from '@/core/normalizer';
import { saveProductsBatch, getStats } from '@/core/storage/manager';
import type { MPBParsedProduct, MPBParsedSearchResults, PriceEntry } from '@/core/types';

export default defineContentScript({
  matches: ['*://*.mpb.com/*', '*://mpb.co.uk/*', '*://*.mpb.co.uk/*'],
  runAt: 'document_start',
  // Default world is ISOLATED - has access to chrome.* APIs
  
  main() {
    console.log('MPB Tracker Bridge: Isolated content script loaded');
    
    // Listen for search results from MAIN world
    window.addEventListener('mpb-tracker:search-results', async (event) => {
      const customEvent = event as CustomEvent<MPBParsedSearchResults>;
      const results = customEvent.detail;
      
      console.log('MPB Tracker Bridge: Received search results', {
        count: results.products.length,
        total: results.totalResults,
      });
      
      await processSearchResults(results);
    });
    
    // Listen for region detection from MAIN world
    window.addEventListener('mpb-tracker:region-detected', (event) => {
      const customEvent = event as CustomEvent<{ region: { code: string; name: string }; url: string }>;
      const { region, url } = customEvent.detail;
      
      console.log('MPB Tracker Bridge: Region detected', region);
      
      // Send to background script
      chrome.runtime.sendMessage({
        type: 'REGION_DETECTED',
        region,
        url,
      });
    });
    
    // Listen for stats requests
    window.addEventListener('mpb-tracker:get-stats', async () => {
      const stats = await getStats();
      window.dispatchEvent(new CustomEvent('mpb-tracker:stats-response', {
        detail: stats,
      }));
    });
  },
});

/**
 * Get region info from current URL
 */
function getCurrentRegion(): { code: string; currency: string } {
  const region = detectMPBRegion(window.location.href);
  
  if (!region) {
    return { code: 'unknown', currency: 'GBP' };
  }
  
  // Map region codes to currencies
  const currencyMap: Record<string, string> = {
    uk: 'GBP',
    us: 'USD',
    de: 'EUR',
    fr: 'EUR',
    eu: 'EUR',
  };
  
  return {
    code: region.code,
    currency: currencyMap[region.code] || 'GBP',
  };
}

/**
 * Process search results and save to storage
 */
async function processSearchResults(results: MPBParsedSearchResults): Promise<void> {
  const { code: regionCode, currency } = getCurrentRegion();
  const timestamp = Date.now();
  const baseUrl = window.location.origin;
  
  // Prepare batch of products to save
  const itemsToSave = results.products
    .filter(product => product.name && product.modelId) // Only valid products
    .map(product => {
      // Normalize the product name
      const normalized = normalizeProductName(product.name);
      
      // Create price entry
      const priceEntry: PriceEntry = {
        price: product.priceMin, // Use minimum price
        currency,
        condition: 'Various', // Search results don't have specific condition
        region: regionCode,
        timestamp,
        url: `${baseUrl}/product/${product.urlSegment}`,
      };
      
      // If there's a price range, we could store both
      // For now, we store the min and note if there's a range
      if (product.priceMax !== product.priceMin) {
        priceEntry.condition = `Various (${formatPrice(product.priceMin, currency)} - ${formatPrice(product.priceMax, currency)})`;
      }
      
      return {
        normalized,
        priceEntry,
        sourceUrl: `${baseUrl}/product/${product.urlSegment}`,
      };
    });
  
  if (itemsToSave.length === 0) {
    console.log('MPB Tracker Bridge: No valid products to save');
    return;
  }
  
  try {
    const savedProducts = await saveProductsBatch(itemsToSave);
    console.log(`MPB Tracker Bridge: Saved ${savedProducts.length} products`);
    
    // Get updated stats
    const stats = await getStats();
    console.log('MPB Tracker Bridge: Storage stats', stats);
    
    // Notify background script about the update
    chrome.runtime.sendMessage({
      type: 'PRODUCTS_SAVED',
      count: savedProducts.length,
      stats,
    });
    
    // Dispatch event for any UI that's listening
    window.dispatchEvent(new CustomEvent('mpb-tracker:products-saved', {
      detail: {
        count: savedProducts.length,
        stats,
      },
    }));
  } catch (error) {
    console.error('MPB Tracker Bridge: Error saving products', error);
  }
}

/**
 * Format price for display
 */
function formatPrice(price: number, currency: string): string {
  const symbols: Record<string, string> = {
    GBP: '£',
    USD: '$',
    EUR: '€',
  };
  
  const symbol = symbols[currency] || currency;
  return `${symbol}${price.toFixed(2)}`;
}
