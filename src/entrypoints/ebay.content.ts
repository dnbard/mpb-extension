/**
 * eBay Content Script
 * Scans eBay.de pages for product names that match stored MPB products
 * and displays (M) icons with price information tooltips
 */

import { normalizeProductName, detectBrand } from '@/core/normalizer';
import { findMatches } from '@/core/matcher/fuzzy-matcher';
import { getAllProducts } from '@/core/storage/manager';
import type { StoredProduct, MatchResult } from '@/core/types';

export default defineContentScript({
  matches: [
    '*://*.ebay.de/*',
    '*://*.ebay.com/*',
    '*://*.ebay.co.uk/*',
    '*://*.ebay.fr/*',
    '*://*.ebay.it/*',
    '*://*.ebay.es/*',
  ],
  runAt: 'document_idle',

  async main() {
    console.log('MPB Tracker: eBay.de content script loaded');
    console.log('MPB Tracker: Current URL:', window.location.href);

    // Wait for page to be ready
    await waitForPageReady();

    // Initial scan with delay for dynamic content
    scheduleScan(500);
    
    // Second scan after more content loads
    scheduleScan(2000);

    // Watch for dynamic content changes (e.g., infinite scroll, AJAX updates)
    observePageChanges();
  },
});

/** CSS class prefix for our injected elements */
const CLASS_PREFIX = 'mpb-tracker';

/** Minimum confidence to show a match */
const MIN_CONFIDENCE = 60;

/** Track processed elements to avoid duplicates */
const processedElements = new WeakSet<Element>();

/** Track elements that already have indicators */
const elementsWithIndicators = new WeakSet<Element>();

/** Cache for matched products to avoid repeated lookups */
const matchCache = new Map<string, MatchResult | null>();

/** Global tooltip element (appended to body for proper z-index) */
let globalTooltip: HTMLElement | null = null;

/** Debounce timer for page scanning */
let scanDebounceTimer: ReturnType<typeof setTimeout> | null = null;

/** Flag to prevent concurrent scans */
let isScanning = false;

/** Regex patterns to identify potential camera/lens text */
const PRODUCT_PATTERNS = [
  /\b(canon|nikon|sony|fuji|fujifilm|panasonic|olympus|sigma|tamron|leica|zeiss|hasselblad|pentax|samyang|rokinon|tokina|viltrox)\b/i,
  /\b\d{1,3}[\s-]?\d{0,3}\s?mm\b/i, // Focal length like 50mm, 24-70mm
  /\bf?\/?[1-9]\.\d\b/i, // Aperture like f/1.8, f2.8
  /\b(ef|rf|ef-m|fe|e-mount|z-mount|x-mount|mft|m43|l-mount)\b/i,
];

/**
 * Wait for the page to be ready for scanning
 */
async function waitForPageReady(): Promise<void> {
  return new Promise((resolve) => {
    if (document.readyState === 'complete') {
      resolve();
    } else {
      window.addEventListener('load', () => resolve());
    }
  });
}

/**
 * Schedule a page scan with debouncing
 */
function scheduleScan(delay = 500): void {
  if (scanDebounceTimer) {
    clearTimeout(scanDebounceTimer);
  }
  scanDebounceTimer = setTimeout(() => {
    scanDebounceTimer = null;
    scanPage();
  }, delay);
}

/**
 * Check if text looks like a camera/lens product
 */
function looksLikeProduct(text: string): boolean {
  // Must match at least one pattern (brand or specs)
  return PRODUCT_PATTERNS.some(pattern => pattern.test(text));
}

/**
 * Scan the entire page for potential product listings
 */
async function scanPage(): Promise<void> {
  // Prevent concurrent scans
  if (isScanning) {
    console.log('MPB Tracker: Scan already in progress, skipping');
    return;
  }
  
  isScanning = true;
  console.log('MPB Tracker: Scanning eBay page for products...');

  try {
    // Get all stored products from storage
    const storedProducts = await getAllProducts();
    
    if (storedProducts.length === 0) {
      console.log('MPB Tracker: No products in storage, skipping scan');
      return;
    }

    console.log(`MPB Tracker: Loaded ${storedProducts.length} products from storage`);

    // Find product title elements on eBay
    const titleElements = findProductTitleElements();
    console.log(`MPB Tracker: Found ${titleElements.length} potential product elements`);

    // Debug: Log first few elements found
    titleElements.slice(0, 3).forEach((el, i) => {
      console.log(`MPB Tracker: Element ${i}:`, el.textContent?.slice(0, 80));
    });

    // Process each element
    let processed = 0;
    let matched = 0;
    let skippedAlreadyProcessed = 0;
    let skippedShortText = 0;
    let skippedNotProduct = 0;
    
    for (const element of titleElements) {
      if (processedElements.has(element)) {
        skippedAlreadyProcessed++;
        continue;
      }

      const text = element.textContent?.trim();
      if (!text || text.length < 10) {
        skippedShortText++;
        continue;
      }

      // Check if text looks like a camera/lens product
      if (!looksLikeProduct(text)) {
        skippedNotProduct++;
        console.log('MPB Tracker: Skipped (not product-like):', text.slice(0, 60));
        continue;
      }

      processed++;
      const wasMatched = await processProductText(text, element, storedProducts);
      if (wasMatched) {
        matched++;
        // Only mark as processed if we successfully matched and injected
        processedElements.add(element);
      } else {
        console.log('MPB Tracker: No match found for:', text.slice(0, 60));
      }
    }
    
    console.log(`MPB Tracker: Scan complete`, {
      totalElements: titleElements.length,
      processed,
      matched,
      skippedAlreadyProcessed,
      skippedShortText,
      skippedNotProduct,
    });
  } finally {
    isScanning = false;
  }
}

/**
 * Find elements that contain product titles on eBay.de
 * Uses multiple strategies: specific selectors + generic text scanning
 */
function findProductTitleElements(): Element[] {
  const elements: Element[] = [];
  const seen = new WeakSet<Element>();

  // Strategy 1: eBay-specific selectors (various layouts)
  const ebaySelectors = [
    // Search results - multiple possible class names
    '.s-item__title',
    '.s-item__title span[role="heading"]',
    '[class*="s-item"] [class*="title"]',
    // Product detail page
    '.x-item-title__mainTitle',
    '.x-item-title__mainTitle span',
    'h1.x-item-title__mainTitle',
    'h1[itemprop="name"]',
    '[data-testid="x-item-title"]',
    // Listing cards
    '.srp-results .s-item h3',
    '.srp-results .s-item__info a',
    // German eBay specific
    '.lvtitle',
    '.lvtitle a',
    '.it-ttl',
    // Saved/watched items
    '.str-item-card__property-title',
    '.item-title',
  ];

  for (const selector of ebaySelectors) {
    try {
      document.querySelectorAll(selector).forEach((el) => {
        if (!seen.has(el) && el.textContent?.trim()) {
          seen.add(el);
          elements.push(el);
        }
      });
    } catch {
      // Invalid selector, skip
    }
  }

  // Strategy 2: Generic approach - find all links and headings with product-like text
  const genericSelectors = ['a', 'h1', 'h2', 'h3', 'span[role="heading"]'];
  
  for (const selector of genericSelectors) {
    document.querySelectorAll(selector).forEach((el) => {
      if (seen.has(el)) return;
      
      const text = el.textContent?.trim();
      if (!text || text.length < 15 || text.length > 300) return;
      
      // Check if it looks like a camera/lens listing
      if (looksLikeProduct(text)) {
        seen.add(el);
        elements.push(el);
      }
    });
  }

  console.log(`MPB Tracker: Selector matches: ${elements.length}`);
  return elements;
}

/**
 * Process a product text and check for matches
 * Returns true if a match was found and indicator was injected
 */
async function processProductText(
  text: string,
  element: Element,
  storedProducts: StoredProduct[]
): Promise<boolean> {
  // Check cache first
  const cacheKey = text.toLowerCase().trim();
  if (matchCache.has(cacheKey)) {
    const cachedMatch = matchCache.get(cacheKey);
    if (cachedMatch) {
      return injectMPBIndicator(element, cachedMatch);
    }
    return false;
  }

  // Normalize the product name from eBay
  const normalized = normalizeProductName(text);
  
  // Skip if we couldn't extract meaningful data
  if (normalized.type === 'accessory' && !normalized.brand) {
    matchCache.set(cacheKey, null);
    return false;
  }

  // Find matches using fuzzy matching
  const matches = findMatches(normalized, storedProducts, MIN_CONFIDENCE);
  
  if (matches.length > 0) {
    const bestMatch = matches[0];
    console.log(`MPB Tracker: Found match for "${text.slice(0, 50)}..."`, {
      confidence: bestMatch.confidence,
      mpbProduct: bestMatch.product.normalizedData.originalName,
    });
    
    matchCache.set(cacheKey, bestMatch);
    return injectMPBIndicator(element, bestMatch);
  } else {
    matchCache.set(cacheKey, null);
    return false;
  }
}

/**
 * Check if an element or its descendants (up to maxDepth) contain an indicator
 */
function hasIndicatorInChildren(element: Element, maxDepth: number): boolean {
  if (maxDepth <= 0) return false;
  
  // Check direct children
  for (const child of element.children) {
    if (child.classList.contains(`${CLASS_PREFIX}-indicator`)) return true;
    if (hasIndicatorInChildren(child, maxDepth - 1)) return true;
  }
  
  return false;
}

/**
 * Check if any ancestor (up to maxLevels) contains an indicator
 */
function hasIndicatorInParents(element: Element, maxLevels: number): boolean {
  let current: Element | null = element.parentElement;
  let level = 0;
  
  while (current && level < maxLevels) {
    // Check if this parent has an indicator as direct child
    for (const child of current.children) {
      if (child.classList.contains(`${CLASS_PREFIX}-indicator`)) return true;
    }
    current = current.parentElement;
    level++;
  }
  
  return false;
}

/**
 * Inject the (M) indicator with tooltip near a matched element
 * Returns true if indicator was successfully injected
 */
function injectMPBIndicator(element: Element, match: MatchResult): boolean {
  // Check if this exact element already has an indicator
  if (elementsWithIndicators.has(element)) return true; // Already has one, consider it success
  
  const parent = element.parentElement;
  if (!parent) return false;
  
  // Check 3 levels of parents for existing indicators
  if (hasIndicatorInParents(element, 3)) {
    console.log('MPB Tracker: Skipping - indicator found in parent');
    return true; // Parent has indicator, consider it covered
  }
  
  // Check 3 levels of children for existing indicators
  if (hasIndicatorInChildren(element, 3)) {
    console.log('MPB Tracker: Skipping - indicator found in children');
    return true; // Child has indicator, consider it covered
  }
  
  // Mark this element
  elementsWithIndicators.add(element);

  // Add styles
  injectStyles();

  // Create the indicator container
  const indicator = document.createElement('span');
  indicator.className = `${CLASS_PREFIX}-indicator`;
  indicator.textContent = 'MPB';
  
  // Show tooltip on hover using global tooltip (appended to body)
  indicator.addEventListener('mouseenter', () => {
    showGlobalTooltip(indicator, match);
  });
  
  indicator.addEventListener('mouseleave', () => {
    hideGlobalTooltip();
  });
  
  // Insert after the element
  if (element.nextSibling) {
    parent.insertBefore(indicator, element.nextSibling);
  } else {
    parent.appendChild(indicator);
  }
  
  console.log('MPB Tracker: Injected indicator for:', element.textContent?.slice(0, 50));
  return true;
}

/**
 * Show the global tooltip positioned near an indicator
 */
function showGlobalTooltip(indicator: HTMLElement, match: MatchResult): void {
  // Create tooltip if it doesn't exist
  if (!globalTooltip) {
    globalTooltip = document.createElement('div');
    globalTooltip.className = `${CLASS_PREFIX}-tooltip`;
    document.body.appendChild(globalTooltip);
  }
  
  // Update tooltip content
  const product = match.product;
  const latestPrice = product.prices[product.prices.length - 1];
  
  const priceStr = latestPrice 
    ? formatPrice(latestPrice.price, latestPrice.currency)
    : 'Price N/A';
  const condition = latestPrice?.condition || 'Unknown';
  const region = latestPrice?.region?.toUpperCase() || '';
  
  const confidenceColor = match.confidence >= 80 
    ? '#22c55e' 
    : match.confidence >= 70 
      ? '#f59e0b' 
      : '#ef4444';

  globalTooltip.innerHTML = `
    <div class="${CLASS_PREFIX}-tooltip-header">
      <strong>MPB Match</strong>
      <span class="${CLASS_PREFIX}-confidence" style="color: ${confidenceColor}">
        ${match.confidence}%
      </span>
    </div>
    <div class="${CLASS_PREFIX}-tooltip-body">
      <div class="${CLASS_PREFIX}-tooltip-name">
        ${escapeHtml(product.normalizedData.originalName)}
      </div>
      <div class="${CLASS_PREFIX}-tooltip-price">
        ${priceStr} ${region ? `(${region})` : ''}
      </div>
      <div class="${CLASS_PREFIX}-tooltip-condition">
        ${escapeHtml(condition)}
      </div>
      <div class="${CLASS_PREFIX}-tooltip-link">
        <a href="${escapeHtml(product.sourceUrl)}" target="_blank" rel="noopener">
          View on MPB →
        </a>
      </div>
    </div>
  `;
  
  // Position tooltip above the indicator
  const rect = indicator.getBoundingClientRect();
  const tooltipWidth = 280;
  
  let left = rect.left + rect.width / 2 - tooltipWidth / 2;
  // Keep tooltip within viewport
  left = Math.max(10, Math.min(left, window.innerWidth - tooltipWidth - 10));
  
  globalTooltip.style.left = `${left + window.scrollX}px`;
  globalTooltip.style.top = `${rect.top + window.scrollY - 8}px`;
  globalTooltip.style.transform = 'translateY(-100%)';
  globalTooltip.style.display = 'block';
}

/**
 * Hide the global tooltip
 */
function hideGlobalTooltip(): void {
  if (globalTooltip) {
    globalTooltip.style.display = 'none';
  }
}


/**
 * Format price with currency symbol
 */
function formatPrice(price: number, currency: string): string {
  const symbols: Record<string, string> = {
    GBP: '£',
    USD: '$',
    EUR: '€',
  };
  const symbol = symbols[currency] || currency + ' ';
  return `${symbol}${price.toFixed(2)}`;
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Inject CSS styles (once)
 */
let stylesInjected = false;

function injectStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    .${CLASS_PREFIX}-indicator {
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      margin-left: 6px !important;
      padding: 2px 6px !important;
      font-size: 11px !important;
      font-weight: 600 !important;
      color: #fff !important;
      background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%) !important;
      border-radius: 4px !important;
      cursor: pointer !important;
      position: relative !important;
      vertical-align: middle !important;
      text-decoration: none !important;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
      transition: transform 0.15s ease, box-shadow 0.15s ease !important;
      box-shadow: 0 1px 3px rgba(99, 102, 241, 0.3) !important;
      pointer-events: auto !important;
      opacity: 1 !important;
      visibility: visible !important;
      z-index: 2147483647 !important;
    }

    .${CLASS_PREFIX}-indicator:hover {
      transform: scale(1.05) !important;
      box-shadow: 0 2px 8px rgba(99, 102, 241, 0.4) !important;
    }

    .${CLASS_PREFIX}-tooltip {
      display: none;
      position: absolute;
      background: #1f2937;
      color: #f3f4f6;
      border-radius: 8px;
      padding: 0;
      width: 280px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255,255,255,0.1);
      z-index: 2147483647;
      font-size: 13px;
      line-height: 1.4;
      pointer-events: none;
      overflow: hidden;
    }

    .${CLASS_PREFIX}-tooltip::after {
      content: '';
      position: absolute;
      top: 100%;
      left: 50%;
      transform: translateX(-50%);
      border: 8px solid transparent;
      border-top-color: #1f2937;
    }

    .${CLASS_PREFIX}-tooltip-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 12px;
      background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
      font-weight: 600;
    }

    .${CLASS_PREFIX}-confidence {
      background: rgba(255, 255, 255, 0.2);
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
    }

    .${CLASS_PREFIX}-tooltip-body {
      padding: 12px;
    }

    .${CLASS_PREFIX}-tooltip-name {
      font-weight: 500;
      margin-bottom: 8px;
      color: #fff;
      word-break: break-word;
    }

    .${CLASS_PREFIX}-tooltip-price {
      font-size: 18px;
      font-weight: 700;
      color: #22c55e;
      margin-bottom: 4px;
    }

    .${CLASS_PREFIX}-tooltip-condition {
      font-size: 12px;
      color: #9ca3af;
      margin-bottom: 10px;
    }

    .${CLASS_PREFIX}-tooltip-link {
      padding-top: 10px;
      border-top: 1px solid #374151;
    }

    .${CLASS_PREFIX}-tooltip-link a {
      color: #818cf8;
      text-decoration: none;
      font-weight: 500;
      font-size: 12px;
    }

    .${CLASS_PREFIX}-tooltip-link a:hover {
      text-decoration: underline;
      color: #a5b4fc;
    }
  `;

  document.head.appendChild(style);
}

/**
 * Observe page for dynamic content changes
 */
function observePageChanges(): void {
  const observer = new MutationObserver((mutations) => {
    let shouldScan = false;

    for (const mutation of mutations) {
      if (mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element && 
              !node.classList.contains(`${CLASS_PREFIX}-indicator`) &&
              !node.classList.contains(`${CLASS_PREFIX}-tooltip`)) {
            shouldScan = true;
            break;
          }
        }
      }
      if (shouldScan) break;
    }

    if (shouldScan) {
      scheduleScan(300);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}
