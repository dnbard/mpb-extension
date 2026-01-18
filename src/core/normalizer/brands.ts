/**
 * Brand detection patterns and utilities
 */

export interface BrandInfo {
  name: string;
  aliases: string[];
  mounts: string[];
}

/** Known camera/lens brands with their aliases and common mounts */
export const BRANDS: Record<string, BrandInfo> = {
  // Major camera manufacturers
  canon: {
    name: 'canon',
    aliases: ['canon', 'eos'],
    mounts: ['ef', 'ef-s', 'ef-m', 'rf'],
  },
  nikon: {
    name: 'nikon',
    aliases: ['nikon', 'nikkor'],
    mounts: ['f', 'z', 'dx', 'fx'],
  },
  sony: {
    name: 'sony',
    aliases: ['sony'],
    mounts: ['e', 'fe', 'a'],
  },
  fujifilm: {
    name: 'fujifilm',
    aliases: ['fujifilm', 'fuji', 'fujinon'],
    mounts: ['x', 'xf', 'xc', 'gf', 'gfx'],
  },
  panasonic: {
    name: 'panasonic',
    aliases: ['panasonic', 'lumix'],
    mounts: ['l', 's', 'mft', 'm43'],
  },
  olympus: {
    name: 'olympus',
    aliases: ['olympus', 'om system', 'om-system', 'zuiko'],
    mounts: ['mft', 'm43', 'om'],
  },
  leica: {
    name: 'leica',
    aliases: ['leica'],
    mounts: ['l', 'm', 'sl', 'tl'],
  },
  hasselblad: {
    name: 'hasselblad',
    aliases: ['hasselblad'],
    mounts: ['xcd', 'hc'],
  },
  pentax: {
    name: 'pentax',
    aliases: ['pentax', 'ricoh'],
    mounts: ['k', 'da', 'fa'],
  },
  
  // Third-party lens manufacturers
  sigma: {
    name: 'sigma',
    aliases: ['sigma'],
    mounts: ['sa', 'l'],
  },
  tamron: {
    name: 'tamron',
    aliases: ['tamron'],
    mounts: [],
  },
  tokina: {
    name: 'tokina',
    aliases: ['tokina'],
    mounts: [],
  },
  samyang: {
    name: 'samyang',
    aliases: ['samyang', 'rokinon', 'xeen'],
    mounts: [],
  },
  zeiss: {
    name: 'zeiss',
    aliases: ['zeiss', 'carl zeiss'],
    mounts: ['za', 'zf', 'ze', 'otus', 'milvus', 'batis', 'loxia', 'touit'],
  },
  voigtlander: {
    name: 'voigtlander',
    aliases: ['voigtlander', 'voigtländer', 'cosina voigtlander'],
    mounts: ['vm', 'sl'],
  },
  laowa: {
    name: 'laowa',
    aliases: ['laowa', 'venus optics', 'venus laowa'],
    mounts: [],
  },
  viltrox: {
    name: 'viltrox',
    aliases: ['viltrox'],
    mounts: [],
  },
  ttartisan: {
    name: 'ttartisan',
    aliases: ['ttartisan', 'tt artisan', '7artisans', '7 artisans'],
    mounts: [],
  },
  meike: {
    name: 'meike',
    aliases: ['meike'],
    mounts: [],
  },
  irix: {
    name: 'irix',
    aliases: ['irix'],
    mounts: [],
  },
  yongnuo: {
    name: 'yongnuo',
    aliases: ['yongnuo', 'yn'],
    mounts: [],
  },
  lensbaby: {
    name: 'lensbaby',
    aliases: ['lensbaby', 'lens baby'],
    mounts: [],
  },
  slr_magic: {
    name: 'slr_magic',
    aliases: ['slr magic', 'slrmagic'],
    mounts: [],
  },
  mitakon: {
    name: 'mitakon',
    aliases: ['mitakon', 'zhongyi', 'zhong yi'],
    mounts: [],
  },
  pergear: {
    name: 'pergear',
    aliases: ['pergear'],
    mounts: [],
  },
  dji: {
    name: 'dji',
    aliases: ['dji'],
    mounts: ['dl'],
  },
  blackmagic: {
    name: 'blackmagic',
    aliases: ['blackmagic', 'bmpcc', 'bmd'],
    mounts: [],
  },
  
  // Vintage/specialty brands
  mamiya: {
    name: 'mamiya',
    aliases: ['mamiya'],
    mounts: [],
  },
  bronica: {
    name: 'bronica',
    aliases: ['bronica', 'zenza bronica'],
    mounts: [],
  },
  contax: {
    name: 'contax',
    aliases: ['contax'],
    mounts: ['c/y', 'g'],
  },
  minolta: {
    name: 'minolta',
    aliases: ['minolta', 'konica minolta'],
    mounts: ['md', 'mc', 'a'],
  },
  schneider: {
    name: 'schneider',
    aliases: ['schneider', 'schneider kreuznach'],
    mounts: [],
  },
};

/** All known mount identifiers across brands */
export const ALL_MOUNTS = [
  // Canon
  'ef', 'ef-s', 'ef-m', 'rf',
  // Nikon
  'f', 'z', 'af-s', 'af-p', 'af-d', 'ai', 'ai-s',
  // Sony
  'e', 'fe', 'a', 'dt',
  // Fujifilm
  'x', 'xf', 'xc', 'gf', 'gfx',
  // Panasonic/Olympus
  'mft', 'm43', 'micro four thirds', 'm4/3',
  // Leica/Panasonic/Sigma
  'l', 'l-mount', 'sl', 'tl', 'm',
  // Others
  'sa', 'k', 'pk',
];

/**
 * Detect brand from product name
 * If multiple brands are found, returns the one that appears first in the string
 */
export function detectBrand(name: string): string | null {
  const lowerName = name.toLowerCase();
  
  // Find all matching brands with their positions
  const matches: Array<{ brand: string; position: number }> = [];
  
  for (const [brandKey, brandInfo] of Object.entries(BRANDS)) {
    for (const alias of brandInfo.aliases) {
      // Escape special regex characters
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      // Use explicit word boundaries that work with numbers
      // Match start of string OR non-alphanumeric before, and end of string OR non-alphanumeric after
      const regex = new RegExp(`(?:^|[^a-zA-Z0-9])(${escaped})(?:[^a-zA-Z0-9]|$)`, 'i');
      const match = lowerName.match(regex);
      
      if (match && match.index !== undefined) {
        // The captured group (match[1]) is the actual brand name
        // Find its position by searching for it starting from match.index
        const position = lowerName.indexOf(match[1].toLowerCase(), match.index);
        matches.push({ brand: brandKey, position });
        break; // Found this brand, no need to check other aliases
      }
    }
  }
  
  if (matches.length === 0) {
    return null;
  }
  
  // Return the brand that appears first in the string
  matches.sort((a, b) => a.position - b.position);
  return matches[0].brand;
}

/**
 * Detect mount from product name
 */
export function detectMount(name: string, brand: string | null): string | null {
  const lowerName = name.toLowerCase();
  
  // Brand-specific mount detection
  if (brand) {
    const brandInfo = BRANDS[brand];
    if (brandInfo) {
      for (const mount of brandInfo.mounts) {
        // Match mount as whole word or with common suffixes
        const regex = new RegExp(`\\b${mount}(?:-mount)?\\b`, 'i');
        if (regex.test(lowerName)) {
          return mount;
        }
      }
    }
  }
  
  // Generic mount detection
  for (const mount of ALL_MOUNTS) {
    const regex = new RegExp(`\\b${mount.replace(/[\/\-]/g, '[\\/-]?')}(?:-mount)?\\b`, 'i');
    if (regex.test(lowerName)) {
      return mount.toLowerCase().replace(/[\/\-]/g, '');
    }
  }
  
  return null;
}
