export interface StudioGarment {
  id: string;
  look: string;
  title: string;
  subtitle: string;
  category: string;
  pricePaise: number;
  image: string;
  cutout: string;
  /** Vertical offset % so hook curve kisses the rail bar cleanly on every garment */
  hookTopPct: number;
  /** Relative width multiplier on the rack so coats look broader than silk dresses */
  widthScale: number;
  /** Optional subtle height lift for trousers/shorter knits */
  rackYOffset?: number;
  fabric: string;
  origin: string;
  note: string;
  sizes: string[];
  colors: { name: string; hex: string; filter?: string }[];
}

/**
 * TEMPORARY CONCEPT PLACEHOLDER CATALOG — imagery generated locally for creative direction
 * review only (zero external paid credits). Replace with final Aura Elite studio photography
 * and verified garment specifications before production launch.
 */
export const STUDIO_GARMENTS: StudioGarment[] = [
  {
    id: "double-breasted-overcoat",
    look: "01",
    title: "Double-Breasted Overcoat",
    subtitle: "Brushed merino wool twill",
    category: "Outerwear",
    pricePaise: 3290000,
    image: "/studio/garment-coat-black.jpg",
    cutout: "/studio/garment-coat-black-cutout.png",
    hookTopPct: -14,
    widthScale: 1.08,
    fabric: "Wool twill (concept placeholder)",
    origin: "Bengaluru Atelier",
    note: "Full-canvas peak lapel cut to hang straight from shoulder to mid-thigh with natural gravity drape.",
    sizes: ["XS", "S", "M", "L", "XL"],
    colors: [
      { name: "Obsidian", hex: "#161617" },
      { name: "Graphite", hex: "#3d3f44", filter: "brightness(1.22) contrast(0.92)" },
      { name: "Espresso", hex: "#352822", filter: "sepia(0.32) brightness(1.06)" },
    ],
  },
  {
    id: "unlined-linen-blazer",
    look: "02",
    title: "Unlined Linen Blazer",
    subtitle: "Natural slubbed flax-silk blend",
    category: "Tailoring",
    pricePaise: 1890000,
    image: "/studio/garment-blazer-ivory.jpg",
    cutout: "/studio/garment-blazer-ivory-cutout.png",
    hookTopPct: -15,
    widthScale: 1.02,
    fabric: "Linen-silk weave (concept placeholder)",
    origin: "Jaipur Studio",
    note: "Unstructured single-breasted tailoring with softened seams designed to ease effortlessly with wear.",
    sizes: ["XS", "S", "M", "L", "XL"],
    colors: [
      { name: "Raw Ivory", hex: "#e6dfd1" },
      { name: "Warm Sand", hex: "#c8b9a1", filter: "brightness(0.92) sepia(0.18)" },
      { name: "Stone", hex: "#b8b4ac", filter: "saturate(0.3) brightness(0.9)" },
    ],
  },
  {
    id: "ribbed-merino-knit",
    look: "03",
    title: "Ribbed Mock-Neck Knit",
    subtitle: "Heavyweight combed merino yarn",
    category: "Knitwear",
    pricePaise: 1190000,
    image: "/studio/garment-knit-espresso.jpg",
    cutout: "/studio/garment-knit-espresso-cutout.png",
    hookTopPct: -15,
    widthScale: 0.96,
    rackYOffset: 0,
    fabric: "Ribbed merino wool (concept placeholder)",
    origin: "Ludhiana Mill",
    note: "Substantial vertical rib structure with double-folded neckband and shaped shoulder saddle.",
    sizes: ["S", "M", "L", "XL"],
    colors: [
      { name: "Espresso", hex: "#4a382e" },
      { name: "Charcoal", hex: "#2a2b2d", filter: "saturate(0.15) brightness(0.9)" },
      { name: "Oat", hex: "#b9a792", filter: "brightness(1.38) saturate(0.55)" },
    ],
  },
  {
    id: "pleated-wool-trouser",
    look: "04",
    title: "Pleated Wide Trouser",
    subtitle: "Tropical wool with knife crease",
    category: "Trousers",
    pricePaise: 1390000,
    image: "/studio/garment-trouser-charcoal.jpg",
    cutout: "/studio/garment-trouser-charcoal-cutout.png",
    hookTopPct: -12,
    widthScale: 0.88,
    rackYOffset: 0,
    fabric: "Tropical virgin wool (concept placeholder)",
    origin: "Bengaluru Atelier",
    note: "Deep double forward pleats hang crisp from a weighted walnut bar with a clean fluid break.",
    sizes: ["28", "30", "32", "34", "36"],
    colors: [
      { name: "Charcoal", hex: "#313336" },
      { name: "Midnight", hex: "#1b1d20", filter: "brightness(0.8)" },
      { name: "Taupe", hex: "#7a7066", filter: "brightness(1.28) sepia(0.2)" },
    ],
  },
  {
    id: "bias-silk-column-dress",
    look: "05",
    title: "Bias-Cut Silk Dress",
    subtitle: "Liquid champagne charmeuse",
    category: "Evening",
    pricePaise: 2490000,
    image: "/studio/garment-dress-champagne.jpg",
    cutout: "/studio/garment-dress-champagne-cutout.png",
    hookTopPct: -13,
    widthScale: 0.86,
    rackYOffset: 0,
    fabric: "Mulberry silk charmeuse (concept placeholder)",
    origin: "Mumbai Atelier",
    note: "Cut strictly on the bias so natural cowl waves catch warm directional light in quiet movement.",
    sizes: ["XS", "S", "M", "L"],
    colors: [
      { name: "Champagne", hex: "#cfc0aa" },
      { name: "Pearl", hex: "#e5e0d8", filter: "brightness(1.1) saturate(0.45)" },
      { name: "Bronze", hex: "#8e7558", filter: "brightness(0.76) contrast(1.06)" },
    ],
  },
];

export function formatStudioInr(paise: number): string {
  return `₹${Math.floor(Math.round(paise) / 100).toLocaleString("en-IN")}`;
}
