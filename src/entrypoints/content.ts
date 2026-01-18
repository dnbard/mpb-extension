/**
 * Content Script for MPB websites
 * Handles region detection and product scraping via AJAX interception
 */

import { detectMPBRegion, isMPBSite } from '@/utils/region';
import type {
  MPBSearchAPIResponse,
  MPBRawProductResult,
  MPBParsedProduct,
  MPBParsedSearchResults,
} from '@/core/types';

/** Pattern to match MPB search API endpoint */
const SEARCH_API_PATTERN = /\/search-service\/product\/query\//;

export default defineContentScript({
  matches: ['*://*.mpb.com/*', '*://mpb.co.uk/*', '*://*.mpb.co.uk/*'],
  runAt: 'document_start', // Run early to intercept requests
  world: 'MAIN', // Run in page context to intercept fetch/XHR
  
  main() {
    console.log('MPB Price Tracker: Content script loaded');
    
    // Set up AJAX interception immediately
    setupAjaxInterception();
    
    // Wait for DOM to be ready for other initialization
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initializeExtension);
    } else {
      initializeExtension();
    }
  },
});

/**
 * Initialize extension features that require DOM
 */
function initializeExtension() {
  const currentUrl = window.location.href;
  
  // Check if we're on an MPB site
  if (!isMPBSite(currentUrl)) {
    console.log('Not an MPB site, content script inactive');
    return;
  }

  // Detect and report the current region
  const region = detectMPBRegion(currentUrl);
  
  if (region) {
    console.log(`MPB Region detected: ${region.name} (${region.code})`);
    
    // Dispatch custom event for region detection (since we're in MAIN world)
    window.dispatchEvent(new CustomEvent('mpb-tracker:region-detected', {
      detail: { region, url: currentUrl }
    }));

    // Add a visual indicator that the extension is active
    addExtensionIndicator(region);
  }

  // Watch for URL changes (SPA navigation)
  let lastUrl = currentUrl;
  const observer = new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      const newRegion = detectMPBRegion(lastUrl);
      
      if (newRegion) {
        window.dispatchEvent(new CustomEvent('mpb-tracker:region-detected', {
          detail: { region: newRegion, url: lastUrl }
        }));
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}

/**
 * Set up interception of fetch and XMLHttpRequest to capture search API responses
 */
function setupAjaxInterception() {
  // Intercept fetch
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const [input] = args;
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    
    const response = await originalFetch.apply(this, args);
    
    // Check if this is the search API
    if (url && SEARCH_API_PATTERN.test(url)) {
      // Clone the response so we can read it without consuming the original
      const clonedResponse = response.clone();
      
      try {
        const data = await clonedResponse.json() as MPBSearchAPIResponse;
        handleSearchResponse(url, data);
      } catch (error) {
        console.error('MPB Tracker: Error parsing search response', error);
      }
    }
    
    return response;
  };

  // Intercept XMLHttpRequest
  const originalXHROpen = XMLHttpRequest.prototype.open;
  const originalXHRSend = XMLHttpRequest.prototype.send;
  
  XMLHttpRequest.prototype.open = function(method: string, url: string | URL, ...rest: unknown[]) {
    // Store the URL on the XHR instance for later reference
    (this as XMLHttpRequest & { _mpbUrl?: string })._mpbUrl = url.toString();
    return originalXHROpen.apply(this, [method, url, ...rest] as Parameters<typeof originalXHROpen>);
  };
  
  XMLHttpRequest.prototype.send = function(...args) {
    const xhr = this as XMLHttpRequest & { _mpbUrl?: string };
    const url = xhr._mpbUrl;
    
    if (url && SEARCH_API_PATTERN.test(url)) {
      xhr.addEventListener('load', function() {
        try {
          const data = JSON.parse(xhr.responseText) as MPBSearchAPIResponse;
          handleSearchResponse(url, data);
        } catch (error) {
          console.error('MPB Tracker: Error parsing XHR search response', error);
        }
      });
    }
    
    return originalXHRSend.apply(this, args);
  };
  
  console.log('MPB Tracker: AJAX interception set up');
}

/**
 * Handle intercepted search API response
 */
function handleSearchResponse(url: string, data: MPBSearchAPIResponse) {
  console.log('MPB Tracker: Search API response intercepted', {
    url,
    totalResults: data.total_results,
    resultCount: data.result_count,
  });
  
  // Parse the raw response into our normalized format
  const parsedResults = parseSearchResults(data);
  
  console.log('MPB Tracker: Parsed products:', parsedResults);
  
  // Dispatch custom event with the parsed data
  window.dispatchEvent(new CustomEvent('mpb-tracker:search-results', {
    detail: parsedResults
  }));
}

/**
 * Parse raw MPB search API response into normalized product data
 */
function parseSearchResults(data: MPBSearchAPIResponse): MPBParsedSearchResults {
  const products: MPBParsedProduct[] = data.results.map(parseProduct);
  
  return {
    totalResults: data.total_results,
    resultCount: data.result_count,
    products,
  };
}

/**
 * Parse a single raw product result into normalized format
 */
function parseProduct(raw: MPBRawProductResult): MPBParsedProduct {
  // Helper to get first value from field or default
  const getFirst = <T>(field: { values: T[] } | undefined, defaultValue: T): T => {
    return field?.values?.[0] ?? defaultValue;
  };
  
  // Parse price from string like "1663900.0" to number like 1663.90
  const parsePrice = (priceStr: string): number => {
    const rawPrice = parseFloat(priceStr);
    if (isNaN(rawPrice)) return 0;
    // MPB stores prices in cents (or smallest currency unit)
    return rawPrice / 100;
  };
  
  return {
    modelId: getFirst(raw.model_id, ''),
    name: getFirst(raw.model_name, ''),
    description: getFirst(raw.model_description, ''),
    urlSegment: getFirst(raw.model_url_segment, ''),
    images: raw.model_images?.values ?? [],
    availableNew: getFirst(raw.model_available_new, 'False') === 'True',
    priceCount: parseInt(getFirst(raw['product_price.count'], '0'), 10),
    priceMin: parsePrice(getFirst(raw['product_price.minimum'], '0')),
    priceMax: parsePrice(getFirst(raw['product_price.maximum'], '0')),
  };
}

/**
 * Adds a small indicator to show the extension is active
 */
function addExtensionIndicator(region: { code: string; name: string }) {
  // Remove existing indicator if any
  const existing = document.getElementById('mpb-tracker-indicator');
  if (existing) {
    existing.remove();
  }

  const indicator = document.createElement('div');
  indicator.id = 'mpb-tracker-indicator';
  indicator.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: linear-gradient(135deg, #00a0dc, #0080b0);
    color: white;
    padding: 8px 16px;
    border-radius: 20px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 12px;
    font-weight: 500;
    box-shadow: 0 4px 12px rgba(0, 160, 220, 0.3);
    z-index: 999999;
    cursor: pointer;
    transition: all 0.2s ease;
    opacity: 0.9;
  `;
  indicator.textContent = `📍 MPB Tracker Active (${region.code.toUpperCase()})`;
  
  indicator.addEventListener('mouseenter', () => {
    indicator.style.opacity = '1';
    indicator.style.transform = 'scale(1.05)';
  });
  
  indicator.addEventListener('mouseleave', () => {
    indicator.style.opacity = '0.9';
    indicator.style.transform = 'scale(1)';
  });

  // Auto-hide after 5 seconds
  setTimeout(() => {
    indicator.style.opacity = '0.6';
  }, 5000);

  document.body.appendChild(indicator);
}
