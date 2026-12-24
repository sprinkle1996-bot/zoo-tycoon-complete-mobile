/**
 * Authentic 2001/2003 Zoo Tycoon full-color shaded medallion & status icons.
 * Modeled after the classic Panda, Cottage Shop, Shovel/Terrain, Iron Fence,
 * Safari Keeper, Gold Coin, Bulldozer, Smiley, Fruit Bowl, Red Cross, and Sprout icons.
 */

export const CLASSIC_DOCK_ICONS = {
  /** Classic crossed wooden shovel & trowel over grassy terrain mound */
  construction: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-c" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#699450"/>
        <stop offset="100%" stop-color="#224224"/>
      </radialGradient>
      <linearGradient id="zt-mound" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#88bd48"/>
        <stop offset="55%" stop-color="#5a8c2c"/>
        <stop offset="100%" stop-color="#6b4b28"/>
      </linearGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-c)" stroke="#d9b252" stroke-width="1.6"/>
    <ellipse cx="18" cy="26.5" rx="11.5" ry="4.6" fill="url(#zt-mound)" stroke="#24190c" stroke-width="1"/>
    <!-- Wooden shovel handle & steel blade -->
    <path d="M10 10 L21 21" stroke="#b87e3c" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M9 9 L12.5 12.5" stroke="#e3b16b" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M19.5 19.5 L25.5 21.5 L24 27 L18.5 25 Z" fill="#b7c2c9" stroke="#2d3840" stroke-width="1.1"/>
    <path d="M20.5 21 L24 22.3" stroke="#f0f6fa" stroke-width="1"/>
    <!-- Pickaxe crossed -->
    <path d="M25.5 10.5 L13.5 22.5" stroke="#99642c" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M21 8.5 Q25.5 9.5 28 14.5 L25.5 15.5 Q23.8 12 20 11 Z" fill="#9eaab2" stroke="#263038" stroke-width="1"/>
  </svg>`,

  /** Iconic Zoo Tycoon Giant Panda medallion (from the original left rail!) */
  animals: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-a" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#76a856"/>
        <stop offset="100%" stop-color="#1f4222"/>
      </radialGradient>
      <radialGradient id="zt-panda-face" cx="40%" cy="32%" r="65%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="78%" stop-color="#eae7dc"/>
        <stop offset="100%" stop-color="#c2beb0"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-a)" stroke="#d9b252" stroke-width="1.6"/>
    <!-- Black Panda Ears -->
    <circle cx="11" cy="11.5" r="4.3" fill="#181a1c" stroke="#0c0d0e" stroke-width="0.9"/>
    <circle cx="25" cy="11.5" r="4.3" fill="#181a1c" stroke="#0c0d0e" stroke-width="0.9"/>
    <!-- Rounded white Panda head -->
    <ellipse cx="18" cy="19.5" rx="10.2" ry="9.2" fill="url(#zt-panda-face)" stroke="#232420" stroke-width="1.1"/>
    <!-- Iconic dark eye patches -->
    <ellipse cx="13.8" cy="18.2" rx="3.1" ry="3.7" transform="rotate(-18 13.8 18.2)" fill="#181a1c"/>
    <ellipse cx="22.2" cy="18.2" rx="3.1" ry="3.7" transform="rotate(18 22.2 18.2)" fill="#181a1c"/>
    <!-- Eye highlights -->
    <circle cx="14.3" cy="17.5" r="1.1" fill="#ffffff"/>
    <circle cx="21.7" cy="17.5" r="1.1" fill="#ffffff"/>
    <circle cx="14.5" cy="17.7" r="0.45" fill="#111"/>
    <circle cx="21.5" cy="17.7" r="0.45" fill="#111"/>
    <!-- Snout & smile -->
    <ellipse cx="18" cy="22.4" rx="2.4" ry="1.6" fill="#1b1c1e"/>
    <path d="M15.8 25 Q18 26.8 20.2 25" fill="none" stroke="#222" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`,

  /** Classic iron bar fence, corner timber posts & lush bush medallion */
  exhibits: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-e" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#65944d"/>
        <stop offset="100%" stop-color="#1e3d21"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-e)" stroke="#d9b252" stroke-width="1.6"/>
    <!-- Background leafy shrub -->
    <circle cx="14" cy="17" r="5.5" fill="#2d6324"/>
    <circle cx="22" cy="16" r="6" fill="#3f7d2e"/>
    <circle cx="18" cy="13.5" r="5.2" fill="#63a341"/>
    <!-- Isometric wood/iron exhibit fence -->
    <path d="M8 21 L18 26.5 L28 21" fill="none" stroke="#d4b16a" stroke-width="2" stroke-linejoin="round"/>
    <path d="M8 15.5 L18 21 L28 15.5" fill="none" stroke="#d4b16a" stroke-width="2" stroke-linejoin="round"/>
    <!-- Vertical iron/wood fence posts -->
    <rect x="7" y="13" width="2.6" height="12" rx="0.8" fill="#805327" stroke="#261709" stroke-width="0.8"/>
    <rect x="16.7" y="17.5" width="2.8" height="12.5" rx="0.8" fill="#9c6935" stroke="#261709" stroke-width="0.8"/>
    <rect x="26.4" y="13" width="2.6" height="12" rx="0.8" fill="#805327" stroke="#261709" stroke-width="0.8"/>
    <line x1="12.5" y1="17.5" x2="12.5" y2="24" stroke="#444d54" stroke-width="1.5"/>
    <line x1="23.5" y1="17.5" x2="23.5" y2="24" stroke="#444d54" stroke-width="1.5"/>
  </svg>`,

  /** Classic khaki safari pith-helmet Zookeeper medallion */
  staff: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-s" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#6a9454"/>
        <stop offset="100%" stop-color="#1e3c22"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-s)" stroke="#d9b252" stroke-width="1.6"/>
    <!-- Khaki Zookeeper shoulders -->
    <path d="M9.5 29 C10.5 23.5 14 22 18 22 C22 22 25.5 23.5 26.5 29 Z" fill="#c2a46c" stroke="#362914" stroke-width="1.1"/>
    <path d="M18 22 L18 29" stroke="#785f32" stroke-width="1.1"/>
    <!-- Face -->
    <circle cx="18" cy="18.2" r="5.2" fill="#f0c39a" stroke="#4f331c" stroke-width="1"/>
    <circle cx="16.2" cy="18" r="0.85" fill="#211810"/>
    <circle cx="19.8" cy="18" r="0.85" fill="#211810"/>
    <path d="M16.4 20.4 Q18 21.6 19.6 20.4" fill="none" stroke="#693e20" stroke-width="1" stroke-linecap="round"/>
    <!-- Classic Safari Pith Helmet -->
    <path d="M10.5 14.8 C11.5 9.2 24.5 9.2 25.5 14.8 Z" fill="#e6cfa0" stroke="#4a381b" stroke-width="1.1"/>
    <ellipse cx="18" cy="15.1" rx="9.2" ry="2.2" fill="#d4b881" stroke="#4a381b" stroke-width="1"/>
    <path d="M12.2 13.6 Q18 14.8 23.8 13.6" fill="none" stroke="#634521" stroke-width="1.6"/>
  </svg>`,

  /** Iconic 2001/2003 timber-roofed cottage/shop medallion (3rd button down in photo-1.png!) */
  buildings: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-b" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#6c9652"/>
        <stop offset="100%" stop-color="#1e3d21"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-b)" stroke="#d9b252" stroke-width="1.6"/>
    <!-- Cream clapboard left & right walls -->
    <polygon points="9.5,19 18,23.2 18,29.2 9.5,25" fill="#efe4c8" stroke="#3b2c1a" stroke-width="1"/>
    <polygon points="18,23.2 26.5,19 26.5,25 18,29.2" fill="#c9ba9a" stroke="#3b2c1a" stroke-width="1"/>
    <!-- Service window / doorway -->
    <polygon points="20,23.2 24.8,20.8 24.8,24.6 20,27" fill="#2e2014"/>
    <!-- Pitched cedar shingle roof -->
    <polygon points="7.5,19.5 18,10.5 18,23.5" fill="#b3743d" stroke="#3d2410" stroke-width="1.1"/>
    <polygon points="18,10.5 28.5,19.5 18,23.5" fill="#7d4c24" stroke="#3d2410" stroke-width="1.1"/>
    <!-- Roof highlight & burger/shop topper -->
    <ellipse cx="18" cy="11.2" rx="4.2" ry="2.4" fill="#e6a640" stroke="#4f2c0f" stroke-width="0.9"/>
    <rect x="14.2" y="11.3" width="7.6" height="1.5" fill="#5e2a12"/>
  </svg>`,

  /** Classic gleaming 3D Gold Dollar Coin medallion (from photo-1.png!) */
  finances: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-f" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#608f49"/>
        <stop offset="100%" stop-color="#19381d"/>
      </radialGradient>
      <radialGradient id="zt-coin" cx="35%" cy="28%" r="70%">
        <stop offset="0%" stop-color="#fff3b0"/>
        <stop offset="55%" stop-color="#e3b644"/>
        <stop offset="100%" stop-color="#8c6216"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-f)" stroke="#d9b252" stroke-width="1.6"/>
    <circle cx="18" cy="18" r="11.5" fill="url(#zt-coin)" stroke="#573c0b" stroke-width="1.3"/>
    <circle cx="18" cy="18" r="9" fill="none" stroke="#fff4bf" stroke-width="0.9" opacity="0.7"/>
    <text x="18" y="23.5" text-anchor="middle" font-family="Fredoka, system-ui, sans-serif" font-size="16" font-weight="800" fill="#2c5c19" stroke="#fff7d1" stroke-width="0.6">$</text>
  </svg>`,

  /** Classic yellow Zoo Tycoon bulldozer medallion */
  bulldoze: `<svg viewBox="0 0 36 36" width="26" height="26" aria-hidden="true">
    <defs>
      <radialGradient id="zt-bg-d" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="#9e483c"/>
        <stop offset="100%" stop-color="#451712"/>
      </radialGradient>
    </defs>
    <circle cx="18" cy="18" r="16.5" fill="url(#zt-bg-d)" stroke="#e6978c" stroke-width="1.6"/>
    <!-- Crawler treads -->
    <rect x="8.5" y="22.5" width="15" height="4.8" rx="2.4" fill="#2b2f33" stroke="#111" stroke-width="1"/>
    <circle cx="11.5" cy="24.9" r="1.2" fill="#9aa4ad"/>
    <circle cx="16" cy="24.9" r="1.2" fill="#9aa4ad"/>
    <circle cx="20.5" cy="24.9" r="1.2" fill="#9aa4ad"/>
    <!-- Yellow cab & engine hood -->
    <rect x="10" y="13.5" width="7.5" height="9" rx="1.4" fill="#f0ba30" stroke="#473308" stroke-width="1"/>
    <rect x="11.5" y="15" width="4.5" height="3.8" rx="0.6" fill="#8ad0eb"/>
    <rect x="17.5" y="16.8" width="6.5" height="5.8" rx="1" fill="#dba01e" stroke="#473308" stroke-width="1"/>
    <!-- Front curved dozer blade -->
    <path d="M24.5 18.5 Q29 19 28.2 26.5 L25.2 26.5 Q25.8 22 23.5 21 Z" fill="#cfd6db" stroke="#2e353b" stroke-width="1"/>
  </svg>`,
} as const;

/**
 * Classic 2001/2003 Animal & Guest Inspector meter icons (directly from photo-1.png's Animal Information panel!)
 */
export const CLASSIC_STAT_ICONS = {
  /** Glossy bright yellow Smiley Face (Happiness) */
  happiness: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <defs>
      <radialGradient id="zt-sm" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#fff380"/>
        <stop offset="65%" stop-color="#f2c429"/>
        <stop offset="100%" stop-color="#b8840e"/>
      </radialGradient>
    </defs>
    <circle cx="11" cy="11" r="9.2" fill="url(#zt-sm)" stroke="#3d2904" stroke-width="1.3"/>
    <circle cx="7.8" cy="8.8" r="1.3" fill="#211706"/>
    <circle cx="14.2" cy="8.8" r="1.3" fill="#211706"/>
    <path d="M6.8 13.2 Q11 17 15.2 13.2" fill="none" stroke="#211706" stroke-width="1.7" stroke-linecap="round"/>
  </svg>`,

  /** Classic Banana & Red Apple (Hunger — right below Smiley in photo-1.png!) */
  hunger: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <!-- Curved yellow banana -->
    <path d="M3.5 13 C5 17 11.5 18.5 15.5 14.5 C12.5 15.5 8 14.5 5.8 11 Z" fill="#f7d643" stroke="#59420a" stroke-width="1"/>
    <!-- Glossy red apple -->
    <circle cx="14.5" cy="12" r="5" fill="#d93829" stroke="#4f110c" stroke-width="1.1"/>
    <ellipse cx="13" cy="10.2" rx="1.3" ry="1.8" fill="#ff8f85" opacity="0.7"/>
    <path d="M14.5 7 L15.5 4.8" stroke="#5c3818" stroke-width="1.4" stroke-linecap="round"/>
    <ellipse cx="17.2" cy="6.4" rx="2.2" ry="1.1" transform="rotate(-25 17.2 6.4)" fill="#5db833"/>
  </svg>`,

  /** Classic bold beveled Red Cross (Health — 3rd icon down in photo-1.png!) */
  health: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <path d="M8 3.2 H14 V8 H18.8 V14 H14 V18.8 H8 V14 H3.2 V8 H8 Z" fill="#e03226" stroke="#fff3e8" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M8.8 4.4 H13.2 V8.8 H17.6 V11 H4.4 V8.8 H8.8 Z" fill="#ff695e" opacity="0.45"/>
  </svg>`,

  /** Classic bright green leafy Sprout / Tree (Suitability — 4th icon down in photo-1.png!) */
  suitability: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <path d="M11 19 V9" stroke="#6b441f" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M11 12.5 C6 12.5 4 8.5 5 5.5 C8.5 5.5 11 8 11 12.5 Z" fill="#63bf34" stroke="#1e4710" stroke-width="1"/>
    <path d="M11 11 C15.8 11 18 7.5 17 4.5 C13.5 4.5 11 7 11 11 Z" fill="#89e04a" stroke="#1e4710" stroke-width="1"/>
  </svg>`,

  /** Gleaming blue water droplet (Thirst / Water Quality) */
  thirst: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <defs>
      <radialGradient id="zt-drop" cx="35%" cy="35%" r="68%">
        <stop offset="0%" stop-color="#c2f0ff"/>
        <stop offset="55%" stop-color="#35a3db"/>
        <stop offset="100%" stop-color="#175982"/>
      </radialGradient>
    </defs>
    <path d="M11 2.8 C11 2.8 17.5 10.2 17.5 14.2 A6.5 6.5 0 0 1 4.5 14.2 C4.5 10.2 11 2.8 11 2.8 Z" fill="url(#zt-drop)" stroke="#0f344d" stroke-width="1.2"/>
    <ellipse cx="8.8" cy="13" rx="1.3" ry="2.3" transform="rotate(-15 8.8 13)" fill="#ffffff" opacity="0.6"/>
  </svg>`,

  /** Classic blue Restroom plaque icon */
  restroom: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <rect x="2.5" y="2.5" width="17" height="17" rx="4" fill="#2e6b99" stroke="#d9ebf7" stroke-width="1.2"/>
    <text x="11" y="14.6" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="8.5" font-weight="900" fill="#ffffff">WC</text>
  </svg>`,

  /** Classic golden star (Training / Show Rating) */
  star: `<svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true">
    <path d="M11 2.2 L13.7 7.8 L19.8 8.6 L15.4 12.9 L16.5 19 L11 16 L5.5 19 L6.6 12.9 L2.2 8.6 L8.3 7.8 Z" fill="#f5c942" stroke="#5e4009" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>`,

  /** Classic golden coin for Top HUD Cash */
  coin: `<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
    <circle cx="10" cy="10" r="8.5" fill="#e6b843" stroke="#6b4b0e" stroke-width="1.3"/>
    <text x="10" y="13.8" text-anchor="middle" font-family="Fredoka, sans-serif" font-size="11.5" font-weight="800" fill="#1e4a12">$</text>
  </svg>`,

  /** Classic golden Zoo Director Trophy */
  trophy: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M7 4 H17 V10 C17 13.5 14.8 15.8 12 16 C9.2 15.8 7 13.5 7 10 Z" fill="#f0c348" stroke="#593c09" stroke-width="1.3"/>
    <path d="M7 6 H4.2 C3.8 9.2 5.2 11 7.4 11.2" fill="none" stroke="#e0ad34" stroke-width="1.8"/>
    <path d="M17 6 H19.8 C20.2 9.2 18.8 11 16.6 11.2" fill="none" stroke="#e0ad34" stroke-width="1.8"/>
    <rect x="10.4" y="15.8" width="3.2" height="3.2" fill="#c99528"/>
    <rect x="7.5" y="19" width="9" height="2.6" rx="1" fill="#704c17" stroke="#e6be57" stroke-width="0.9"/>
  </svg>`,
} as const;

/** Classic 2003 Zookeeper Advisor portrait for cream-parchment Recommendation cards */
export const ZOOKEEPER_PORTRAIT_SVG = `<svg viewBox="0 0 56 56" width="46" height="46" aria-hidden="true">
  <defs>
    <radialGradient id="zt-zk-bg" cx="45%" cy="35%" r="70%">
      <stop offset="0%" stop-color="#8cb369"/>
      <stop offset="100%" stop-color="#355228"/>
    </radialGradient>
    <linearGradient id="zt-zk-hat" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2dfb3"/>
      <stop offset="100%" stop-color="#c4a668"/>
    </linearGradient>
    <linearGradient id="zt-zk-shirt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d4ba7f"/>
      <stop offset="100%" stop-color="#9e8249"/>
    </linearGradient>
  </defs>
  <rect x="1.5" y="1.5" width="53" height="53" rx="10" fill="url(#zt-zk-bg)" stroke="#7b8c58" stroke-width="2.5"/>
  <!-- Soft savannah sunlight halo -->
  <circle cx="28" cy="24" r="18" fill="#f7e9b5" opacity="0.22"/>
  <!-- Khaki safari uniform & collar -->
  <path d="M10 53 C11.5 41 18 37.5 28 37.5 C38 37.5 44.5 41 46 53 Z" fill="url(#zt-zk-shirt)" stroke="#4f3d1d" stroke-width="1.5"/>
  <path d="M22 38 L28 45 L34 38" fill="#5e4722" stroke="#3d2d14" stroke-width="1"/>
  <path d="M28 45 L28 53" stroke="#695228" stroke-width="1.2"/>
  <!-- Pocket flap & tiny brass badge -->
  <rect x="33" y="44" width="7" height="5" rx="1" fill="#b39557" stroke="#5e4722" stroke-width="0.9"/>
  <circle cx="19" cy="45" r="2.2" fill="#f0c94f" stroke="#6e4f0e" stroke-width="0.8"/>
  <!-- Neck & warm smiling face -->
  <rect x="24.5" y="33" width="7" height="6" rx="2" fill="#e6b385"/>
  <ellipse cx="28" cy="26.5" rx="10" ry="10.2" fill="#f5c99f" stroke="#6b4423" stroke-width="1.3"/>
  <!-- Friendly eyes, eyebrows & smile -->
  <path d="M22.2 23.2 Q24.2 22 26 23.1" fill="none" stroke="#4d3118" stroke-width="1.2" stroke-linecap="round"/>
  <path d="M30 23.1 Q31.8 22 33.8 23.2" fill="none" stroke="#4d3118" stroke-width="1.2" stroke-linecap="round"/>
  <circle cx="24.3" cy="26" r="1.45" fill="#1f1710"/>
  <circle cx="31.7" cy="26" r="1.45" fill="#1f1710"/>
  <circle cx="24.8" cy="25.5" r="0.45" fill="#fff"/>
  <circle cx="32.2" cy="25.5" r="0.45" fill="#fff"/>
  <path d="M24.2 30.8 Q28 33.8 31.8 30.8" fill="none" stroke="#784221" stroke-width="1.5" stroke-linecap="round"/>
  <!-- Classic safari pith helmet -->
  <path d="M14.5 21 C15.8 10.2 40.2 10.2 41.5 21 Z" fill="url(#zt-zk-hat)" stroke="#5c4720" stroke-width="1.4"/>
  <path d="M16.5 18.8 Q28 21.2 39.5 18.8" fill="none" stroke="#6b4822" stroke-width="2.6"/>
  <ellipse cx="28" cy="21.2" rx="16.5" ry="3.6" fill="#d9bf86" stroke="#5c4720" stroke-width="1.3"/>
  <!-- Tiny clipboard edge on right -->
  <rect x="42" y="38" width="9" height="12" rx="1.5" fill="#7d5227" stroke="#3b240d" stroke-width="1"/>
  <rect x="43.5" y="40" width="6" height="8.5" fill="#f8f1dc"/>
  <line x1="44.5" y1="42.5" x2="48.5" y2="42.5" stroke="#5c6e4b" stroke-width="1"/>
  <line x1="44.5" y1="45" x2="48.5" y2="45" stroke="#5c6e4b" stroke-width="1"/>
</svg>`;

