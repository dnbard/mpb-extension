/**
 * MPB Region Detection Utilities
 * Detects the current MPB region based on URL patterns
 */

export interface MPBRegion {
  code: string;
  name: string;
  currency: string;
  currencySymbol: string;
  domain: string;
}

export const MPB_REGIONS: Record<string, MPBRegion> = {
  uk: {
    code: 'uk',
    name: 'United Kingdom',
    currency: 'GBP',
    currencySymbol: '£',
    domain: 'mpb.co.uk',
  },
  us: {
    code: 'us',
    name: 'United States',
    currency: 'USD',
    currencySymbol: '$',
    domain: 'mpb.com/en-us',
  },
  de: {
    code: 'de',
    name: 'Germany',
    currency: 'EUR',
    currencySymbol: '€',
    domain: 'mpb.com/de-de',
  },
  fr: {
    code: 'fr',
    name: 'France',
    currency: 'EUR',
    currencySymbol: '€',
    domain: 'mpb.com/fr-fr',
  },
  eu: {
    code: 'eu',
    name: 'Europe',
    currency: 'EUR',
    currencySymbol: '€',
    domain: 'mpb.com/en-eu',
  },
};

/**
 * Detects the MPB region from a URL
 * @param url - The URL to analyze
 * @returns The detected region or null if not an MPB site
 */
export function detectMPBRegion(url: string): MPBRegion | null {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname;
    const pathname = urlObj.pathname;

    // UK domain
    if (hostname.includes('mpb.co.uk')) {
      return MPB_REGIONS.uk;
    }

    // mpb.com with regional paths
    if (hostname.includes('mpb.com')) {
      // Check for EU region (en-eu)
      if (pathname.startsWith('/en-eu')) {
        return MPB_REGIONS.eu;
      }
      // Check for Germany (de-de)
      if (pathname.startsWith('/de-de')) {
        return MPB_REGIONS.de;
      }
      // Check for France (fr-fr)
      if (pathname.startsWith('/fr-fr')) {
        return MPB_REGIONS.fr;
      }
      // Check for explicit US path (en-us)
      if (pathname.startsWith('/en-us')) {
        return MPB_REGIONS.us;
      }
      // Default to US for mpb.com without regional path
      return MPB_REGIONS.us;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Checks if a URL is an MPB website
 * @param url - The URL to check
 * @returns true if the URL is an MPB site
 */
export function isMPBSite(url: string): boolean {
  return detectMPBRegion(url) !== null;
}

/**
 * Gets all supported MPB regions
 * @returns Array of all supported regions
 */
export function getAllRegions(): MPBRegion[] {
  return Object.values(MPB_REGIONS);
}
