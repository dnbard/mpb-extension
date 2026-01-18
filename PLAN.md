# MPB Price Tracker Chrome Extension - Project Plan

## 1. Project Overview

A Chrome extension that:
- Scrapes lens and camera prices from MPB.com (multiple regions)
- Stores data locally using Chrome Extension Storage
- Displays MPB prices on other marketplaces (eBay, etc.) when matching products are found
- Uses fuzzy matching to identify the same product across different naming conventions

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     Chrome Extension                             │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │   Popup     │  │  Options    │  │   Background Service    │  │
│  │    UI       │  │   Page      │  │       Worker            │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│                                              │                   │
│  ┌───────────────────────────────────────────┼─────────────────┐│
│  │              Content Scripts              │                 ││
│  │  ┌─────────────┐  ┌─────────────────────┐ │                 ││
│  │  │ MPB Scraper │  │ Target Site Matcher │◄┘                 ││
│  │  │  (Source)   │  │  (eBay, etc.)       │                   ││
│  │  └──────┬──────┘  └──────────┬──────────┘                   ││
│  └─────────┼────────────────────┼──────────────────────────────┘│
│            │                    │                                │
│  ┌─────────▼────────────────────▼──────────────────────────────┐│
│  │                    Core Modules                              ││
│  │  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐ ││
│  │  │   Storage    │  │    Fuzzy     │  │  Product Name      │ ││
│  │  │   Manager    │  │   Matcher    │  │  Normalizer        │ ││
│  │  │  (IndexedDB) │  │              │  │                    │ ││
│  │  └──────────────┘  └──────────────┘  └────────────────────┘ ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

---

## 3. Module Breakdown

### 3.1 Product Name Normalizer (Critical Module)

**Purpose:** Parse and standardize product names into a structured format for comparison.

**Input examples:**
- `"Canon EF 50mm f/1.8 STM"`
- `"Canon 50 1.8 STM lens"`
- `"EF 50mm F1.8 STM Canon"`
- `"Canon EF50mm f/1.8STM"`

**Normalized output structure:**
```typescript
interface NormalizedProduct {
  type: 'lens' | 'camera' | 'accessory';
  brand: string;           // "canon"
  mount: string;           // "ef", "rf", "e", "z", etc.
  model: string;           // For cameras: "5d mark iv"
  focalLength: {           // For lenses
    min: number;           // 50
    max: number;           // 50 (same for prime, different for zoom)
  };
  aperture: {              // For lenses
    min: number;           // 1.8
    max: number;           // 1.8
  };
  features: string[];      // ["stm", "is", "usm", "vr", etc.]
  originalName: string;    // Keep original for reference
}
```

**Challenges to solve:**
- Brand detection (Canon, Nikon, Sony, Sigma, Tamron, etc.)
- Mount/series detection (EF, RF, E, FE, Z, F, etc.)
- Focal length extraction (50mm, 24-70mm, 70-200)
- Aperture extraction (f/1.8, F1.8, 1:1.8, f2.8-4)
- Feature keywords (IS, VR, OSS, STM, USM, AF-S, etc.)

---

### 3.2 Fuzzy Matcher

**Purpose:** Compare two normalized products and return a confidence score.

**Matching strategy:**
1. **Exact attribute matching** (high weight)
   - Brand must match
   - Type must match
   - Focal length must match (with tolerance for rounding)
   - Aperture must match (with tolerance)

2. **Feature matching** (medium weight)
   - Compare feature arrays
   - Handle synonyms (IS ↔ VR ↔ OSS for stabilization)

3. **String similarity fallback** (low weight)
   - Levenshtein distance on remaining unmatched parts
   - Jaro-Winkler for fuzzy text comparison

**Output:**
```typescript
interface MatchResult {
  confidence: number;      // 0-100
  matchedAttributes: string[];
  product: StoredProduct;
}
```

---

### 3.3 Storage Manager

**Purpose:** Persist and query product data using chrome.storage. Data needs to be ready to import/export as JSON (later).

**Schema:**
```typescript
interface StoredProduct {
  id: string;              // UUID
  normalizedData: NormalizedProduct;
  prices: PriceEntry[];
  lastUpdated: number;
  sourceUrl: string;
}

interface PriceEntry {
  price: number;
  currency: string;        // "GBP", "USD", "EUR"
  condition: string;       // "Excellent", "Good", "Well Used", etc.
  region: string;          // "uk", "us", "eu"
  timestamp: number;
  url: string;
}
```

**Indexes for fast querying:**
- Brand + focal length (for lenses)
- Brand + model (for cameras)
- Full-text search on original name

---

### 3.4 MPB Scraper (Content Script)

**Purpose:** Extract product data from MPB website pages.

**Supported regions:**
- mpb.com (US)
- mpb.co.uk (UK)
- mpb.com/de-de (Germany)
- mpb.com/fr-fr (France)

**Data Collection Method:** AJAX Interception (not DOM scraping)

Instead of parsing DOM elements, we intercept the MPB search API responses directly:
- Endpoint: `GET /search-service/product/query/?filter_query...`
- Intercepts both `fetch` and `XMLHttpRequest` calls
- Runs in `world: 'MAIN'` to access page context
- More reliable than DOM scraping (no CSS selector dependencies)

**Raw API Response Structure:**
```typescript
interface MPBSearchAPIResponse {
  facets: unknown;
  result_count: number;
  spellcheck: unknown;
  total_results: number;
  results: MPBRawProductResult[];
}
```

**Parsed Product Data:**
```typescript
interface MPBParsedProduct {
  modelId: string;
  name: string;
  description: string;
  urlSegment: string;
  images: string[];
  availableNew: boolean;
  priceCount: number;
  priceMin: number;  // Converted from cents to currency units
  priceMax: number;  // e.g., "1663900.0" → 1663.90
}
```

**Events Dispatched:**
- `mpb-tracker:search-results` - Fired when search API response is intercepted
- `mpb-tracker:region-detected` - Fired when region changes

---

### 3.5 Target Site Matcher (Content Script)

**Purpose:** Detect products on other marketplaces and display MPB prices.

**Target sites (Phase 1):**
- eBay.de ✅ (implemented)
- eBay.com / eBay.co.uk (planned)
- Amazon (optional, harder to match)
- Facebook Marketplace (optional)
- KEH.com
- B&H Photo
- Adorama

**Workflow:**
1. Detect product listing on page
2. Extract product name from listing
3. Normalize product name
4. Query storage for matches (fuzzy)
5. If match found with high confidence, inject price display

**UI injection:**
- Small badge/tooltip near the product
- Shows: MPB price range, condition, link to MPB listing
- Non-intrusive, dismissible

---

### 3.6 Background Service Worker

**Responsibilities:**
- Coordinate between content scripts
- Handle storage operations
- Periodic data cleanup/maintenance
- Cross-origin requests if needed
- Badge icon updates (show status)

---

### 3.7 Popup UI

**Features:**
- Show extension status (enabled/disabled)
- Display statistics (products tracked, last sync)
- Quick settings toggle
- Manual search functionality
- Region selector

---

### 3.8 Options Page

**Settings:**
- Enable/disable for specific sites
- Confidence threshold for matches
- Display preferences
- Data management (export/import/clear)
- Region preferences

---

## 4. Technical Stack

| Component | Technology |
|-----------|------------|
| Language | TypeScript |
| Build Tool | WXT (Vite-based) |
| Storage | chrome.storage.local (with custom indexing) |
| Fuzzy Matching | Custom weighted matcher + Levenshtein |
| UI Framework | React 18 |
| Styling | Tailwind CSS |
| Testing | Vitest + Playwright (planned) |

---

## 5. Development Phases

### Phase 1: Foundation (MVP)
- [x] Project setup (manifest v3, build config)
- [x] Storage schema and manager
- [x] Product name normalizer (brands, mounts, focal length, aperture, features)
- [x] MPB scraper via AJAX interception (all regions)
- [x] Basic popup UI

### Phase 2: Matching & Display
- [x] Fuzzy matcher implementation
- [x] eBay content script (ebay.de)
- [x] Price display injection UI ((M) icon with tooltip)
- [ ] Confidence tuning

### Phase 3: Multi-Region & Polish
- [ ] Additional MPB regions
- [ ] Additional target sites
- [ ] Options page
- [ ] Data export/import
- [ ] Performance optimization

### Phase 4: Advanced Features
- [ ] Price history tracking
- [ ] Price alerts
- [ ] Statistics/analytics view
- [ ] Manual product addition

---

## 6. Key Technical Challenges

### 6.1 Fuzzy Matching Accuracy
**Problem:** Same product named differently across sites

**Solutions:**
- ✅ Build comprehensive regex patterns for each brand (15+ brands supported)
- ✅ Maintain synonym/alias dictionary (feature synonyms: IS↔VR↔OSS, etc.)
- ✅ Weighted attribute matching (brand, type, focal length, aperture, features)
- ✅ Levenshtein distance for string similarity fallback
- Allow user corrections to improve matching (future)

### 6.2 MPB DOM Changes
**Problem:** Website structure may change

**Solutions:**
- ✅ **AJAX interception instead of DOM scraping** - Intercept search API responses directly
- API structure is more stable than DOM
- Falls back gracefully if API changes (logs error, continues)
- Add error reporting for parsing failures

### 6.3 Storage Limits
**Problem:** Chrome storage has limits (~5MB sync, ~10MB local)

**Solutions:**
- ✅ Using chrome.storage.local (10MB+ limit, sufficient for MVP)
- ✅ Indexed storage for fast lookups (by searchKey, brand, type)
- ✅ Export/import functionality for data portability
- Implement data expiration/cleanup (future)
- Migrate to IndexedDB if needed (future)

### 6.4 Cross-Site Injection
**Problem:** Different DOM structures on target sites

**Solutions:**
- Site-specific content scripts
- Shadow DOM for injected UI (style isolation)
- Configurable injection points

---

## 7. File Structure

```
mpb-extension/
├── src/
│   ├── entrypoints/           # WXT entry points
│   │   ├── background.ts      # Service worker ✅
│   │   ├── content.ts         # MPB AJAX interception (MAIN world) ✅
│   │   ├── bridge.content.ts  # Chrome API bridge (ISOLATED world) ✅
│   │   ├── ebay.content.ts    # eBay.de price matcher ✅
│   │   └── popup/             # Popup UI ✅
│   │       ├── index.html
│   │       ├── main.tsx
│   │       └── App.tsx
│   ├── assets/
│   │   └── style.css          # Tailwind styles ✅
│   ├── core/
│   │   ├── normalizer/        # Product name parsing ✅
│   │   │   ├── index.ts       # Main normalizer + search key generation ✅
│   │   │   ├── brands.ts      # Brand/mount detection (15+ brands) ✅
│   │   │   ├── lenses.ts      # Lens parsing (focal, aperture, features) ✅
│   │   │   └── cameras.ts     # Camera model detection ✅
│   │   ├── matcher/           # Fuzzy matching ✅
│   │   │   └── fuzzy-matcher.ts  # Weighted matching + Levenshtein ✅
│   │   ├── storage/           # Storage manager ✅
│   │   │   └── manager.ts     # chrome.storage.local with indexing ✅
│   │   └── types/
│   │       └── index.ts       # Core type definitions + MPB API types ✅
│   ├── utils/
│   │   ├── region.ts          # Region detection ✅
│   │   └── messaging.ts       # Extension messaging ✅
│   └── public/
│       └── icon.svg           # Extension icon ✅
├── .gitignore                 # ✅
├── package.json               # ✅
├── tsconfig.json              # ✅
├── wxt.config.ts              # WXT configuration ✅
├── tailwind.config.js         # ✅
├── postcss.config.js          # ✅
└── PLAN.md                    # This file ✅
```

---

## 8. Implementation Rules

### General Principles
1. **DRY (Don't Repeat Yourself)** - Extract common logic into shared modules
2. **Single Responsibility** - Each module handles one concern
3. **Progressive Enhancement** - Start simple, add complexity only when needed
4. **Type Safety** - Use TypeScript strictly, no `any` types

### Code Style
- Use ESLint + Prettier for consistency
- Prefer functional patterns over classes where appropriate
- Document complex logic with JSDoc comments
- Keep functions small and focused

### Testing Strategy
- Unit tests for normalizer and matcher (critical paths)
- Integration tests for storage operations
- Manual testing for content scripts (DOM interactions)

### Error Handling
- Graceful degradation on scraping failures
- User-friendly error messages in popup
- Silent failures in background (log only)

---

## 9. Reference Links

- [Chrome Extension Manifest V3](https://developer.chrome.com/docs/extensions/mv3/)
- [Dexie.js Documentation](https://dexie.org/)
- [Fuse.js Documentation](https://fusejs.io/)
- [WXT Framework](https://wxt.dev/)
- [CRXJS Vite Plugin](https://crxjs.dev/vite-plugin)

---

## 10. Next Steps

1. ✅ Plan documented
2. ✅ Research MPB API structure (using AJAX interception instead of DOM)
3. ✅ Set up project scaffolding (WXT + React + TypeScript + Tailwind)
4. ✅ Build MVP scraper (AJAX interception)
5. ✅ Implement storage manager
6. ✅ Implement core normalizer
7. ✅ Connect scraper to storage
8. ⬜ Build eBay content script for price display
9. ⬜ Update popup to show real storage stats
10. ⬜ Add data export/import UI

## 11. Implementation Progress

### Completed (Jan 2026)

#### Initial Project Setup
- ✅ Created project with WXT framework (modern Chrome extension dev)
- ✅ Configured TypeScript with strict mode
- ✅ Set up React 18 for popup UI
- ✅ Integrated Tailwind CSS for styling
- ✅ Created manifest v3 configuration

#### Popup UI
- ✅ Built React-based popup with modern design
- ✅ Shows extension status (enabled/disabled toggle)
- ✅ **Displays current region** when on MPB sites
- ✅ Shows all supported regions (UK, US, Germany, France, EU)
- ✅ Statistics placeholder (products tracked, last sync)

#### Content Scripts
- ✅ **MAIN world script** (`content.ts`) for AJAX interception
  - Region detection from URL (mpb.co.uk → UK, mpb.com → US, etc.)
  - Intercepts both `fetch` and `XMLHttpRequest`
  - Parses raw API response into `MPBParsedProduct` format
  - Price conversion from cents (e.g., "1663900.0" → 1663.90)
  - Dispatches custom events (`mpb-tracker:search-results`)
- ✅ **ISOLATED world script** (`bridge.content.ts`) for Chrome APIs
  - Listens for events from MAIN world script
  - Normalizes products and saves to storage
  - Sends messages to background script
  - Visual indicator when extension is active

#### Background Service Worker
- ✅ Message handling between popup and content scripts
- ✅ Tab region tracking
- ✅ URL change detection
- ✅ Badge updates with product count
- ✅ Stats caching for popup

#### Product Normalizer (`src/core/normalizer/`)
- ✅ **Brand detection** - 15+ brands (Canon, Nikon, Sony, Fuji, etc.)
- ✅ **Mount detection** - EF, RF, E, FE, Z, X, MFT, L-mount, etc.
- ✅ **Lens parsing** - focal length, aperture, features extraction
- ✅ **Camera parsing** - model detection, sensor type, features
- ✅ **Feature normalization** - synonyms (IS↔VR↔OSS, STM↔stepping motor)
- ✅ **Search key generation** - for fast lookups

#### Fuzzy Matcher (`src/core/matcher/`)
- ✅ **Weighted attribute matching**
  - Brand (25%), Type (10%), Mount (10%)
  - Focal length (25%), Aperture (15%), Features (10%)
  - String similarity fallback (5%)
- ✅ **Feature synonym handling** (IS↔VR↔OSS for stabilization)
- ✅ **Levenshtein distance** for string similarity
- ✅ **Quick pre-filter** for performance optimization
- ✅ **Confidence scoring** (0-100 scale)

#### Storage Manager (`src/core/storage/`)
- ✅ **chrome.storage.local** persistence
- ✅ **Indexed lookups** by searchKey, brand, type
- ✅ **Batch save** for multiple products
- ✅ **Price history** tracking per product
- ✅ **Export/import** functionality
- ✅ **Statistics** tracking (total products, by type, by brand)

#### Core Utilities
- ✅ Region detection module with all supported regions
- ✅ TypeScript type definitions for products, prices, settings
- ✅ Messaging utilities for extension communication
- ✅ **MPB API types** (`MPBSearchAPIResponse`, `MPBRawProductResult`)
- ✅ **Parsed product types** (`MPBParsedProduct`, `MPBParsedSearchResults`)

#### eBay Content Script (`src/entrypoints/ebay.content.ts`)
- ✅ **Page scanning** - Finds product titles on eBay.de pages
- ✅ **Fuzzy matching** - Matches eBay listings to stored MPB products
- ✅ **(M) icon injection** - Visual indicator for matched products
- ✅ **Tooltip with details** - Shows MPB price, condition, region, confidence
- ✅ **Direct link to MPB** - Click through to MPB product page
- ✅ **Dynamic content handling** - MutationObserver for AJAX/infinite scroll
- ✅ **Match caching** - Avoids repeated lookups for same text
- ✅ **Modern UI** - Gradient styling, hover effects, responsive tooltip

### Build & Development
- ✅ `npm run dev` - Development mode with hot reload
- ✅ `npm run build` - Production build to `.output/chrome-mv3/`
- ✅ Extension loads successfully in Chrome
- ✅ Three content scripts: MAIN (AJAX) + ISOLATED (storage) + eBay (matcher)
