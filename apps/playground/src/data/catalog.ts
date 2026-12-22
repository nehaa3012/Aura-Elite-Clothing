export interface SwatchOption {
  code: string;
  label: string;
  hex: string;
  roughness: number;
  sheen: number;
  metalness?: number;
}

export interface GarmentHotspot {
  id: string;
  label: string;
  detail: string;
  position: [number, number, number];
}

export interface PlaygroundGarment {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  pricePaise: number;
  mrpPaise: number;
  currency: "INR";
  modelUrl: string;
  posterUrl: string;
  turntableFrames?: string[];
  fabric: string;
  gsm: number;
  fit: string;
  origin: string;
  care: string;
  sizes: string[];
  swatches: SwatchOption[];
  hotspots: GarmentHotspot[];
  lookNumber: string;
  description: string;
  cameraY: number;
  scale?: number;
}

const BLAZER_TURNTABLE = Array.from(
  { length: 24 },
  (_, i) => `/turntable/blazer/frame_${String(i).padStart(2, "0")}.jpg`,
);

/**
 * Read-only mock catalog DTOs mirroring @aura/contracts shapes.
 * Zero business state lives inside Three.js / R3F components.
 */
export const PLAYGROUND_GARMENTS: PlaygroundGarment[] = [
  {
    id: "garment-blazer-01",
    slug: "obsidian-shawl-blazer",
    title: "Deconstructed Shawl Blazer",
    subtitle: "Double-breasted Merino wool",
    category: "Outerwear",
    pricePaise: 2490000,
    mrpPaise: 2890000,
    currency: "INR",
    modelUrl: "/models/blazer.glb",
    posterUrl: "/posters/blazer.png",
    turntableFrames: BLAZER_TURNTABLE,
    fabric: "100% Super 120s Merino wool twill",
    gsm: 295,
    fit: "Relaxed architectural shoulder",
    origin: "Bengaluru, India",
    care: "Dry clean only; steam vertically on contoured cedar hanger",
    sizes: ["XS", "S", "M", "L", "XL"],
    lookNumber: "01",
    description:
      "Cut with a fluid shawl lapel that wraps continuously around the collar. Unfused chest canvas softens with wear and drapes straight over fine knitwear or crisp poplin.",
    cameraY: -0.45,
    scale: 1,
    swatches: [
      { code: "obsidian", label: "Obsidian Wool", hex: "#1c1c1e", roughness: 0.86, sheen: 0.45 },
      { code: "espresso", label: "Deep Espresso", hex: "#3d2f28", roughness: 0.84, sheen: 0.42 },
      { code: "slate", label: "Slate Charcoal", hex: "#4a4e54", roughness: 0.88, sheen: 0.38 },
      { code: "stone", label: "Warm Chalk", hex: "#c8bfb2", roughness: 0.9, sheen: 0.25 },
    ],
    hotspots: [
      {
        id: "lapel",
        label: "Continuous Shawl Collar",
        detail: "Low-sheen silk-blend facing rolls cleanly without break lines.",
        position: [0.06, -0.24, 0.09],
      },
      {
        id: "buttons",
        label: "Brushed Brass Hardware",
        detail: "Four solid matte-brass buttons anchored with French thread shanks.",
        position: [0.04, -0.47, 0.09],
      },
      {
        id: "pocket",
        label: "Welted Hip Pocket",
        detail: "Reinforced bar-tack corners preserve the clean torso drape.",
        position: [-0.1, -0.6, 0.09],
      },
    ],
  },
  {
    id: "garment-overshirt-02",
    slug: "sandstone-linen-overshirt",
    title: "Mandarin Linen Overshirt",
    subtitle: "Heavyweight Belgian-weave flax",
    category: "Shirting",
    pricePaise: 980000,
    mrpPaise: 1180000,
    currency: "INR",
    modelUrl: "/models/overshirt.glb",
    posterUrl: "/posters/overshirt.png",
    fabric: "100% Enzyme-washed long-staple linen",
    gsm: 240,
    fit: "Boxy straight silhouette",
    origin: "Jaipur, India",
    care: "Cold gentle wash, line dry in shade, iron damp",
    sizes: ["S", "M", "L", "XL"],
    lookNumber: "02",
    description:
      "Structured enough to layer as a light jacket, breathable enough for humid coastal evenings. Features a crisp stand collar, concealed front placket, and single architectural chest pocket.",
    cameraY: -0.42,
    scale: 1,
    swatches: [
      { code: "sandstone", label: "Raw Sandstone", hex: "#b5a692", roughness: 0.92, sheen: 0.25 },
      { code: "ivory", label: "Undyed Ivory", hex: "#ddd7cb", roughness: 0.92, sheen: 0.22 },
      { code: "olive", label: "Moss Olive", hex: "#5a5d48", roughness: 0.9, sheen: 0.28 },
      { code: "obsidian", label: "Washed Black", hex: "#232325", roughness: 0.89, sheen: 0.3 },
    ],
    hotspots: [
      {
        id: "collar",
        label: "Mandarin Stand Collar",
        detail: "Double-interfaced 3.2 cm band sits clean open or buttoned.",
        position: [0.0, -0.11, 0.06],
      },
      {
        id: "pocket",
        label: "Single Chest Pocket",
        detail: "Aligned cleanly across the weft grain with hidden interior stitch.",
        position: [0.09, -0.29, 0.09],
      },
    ],
  },
  {
    id: "garment-trousers-03",
    slug: "espresso-pleated-trouser",
    title: "Wide-Leg Pleated Trouser",
    subtitle: "Crisp front-creased tropical wool",
    category: "Trousers",
    pricePaise: 1290000,
    mrpPaise: 1490000,
    currency: "INR",
    modelUrl: "/models/trousers.glb",
    posterUrl: "/posters/trousers.png",
    fabric: "88% Virgin wool, 12% mulberry silk",
    gsm: 225,
    fit: "High-rise full straight leg",
    origin: "Bengaluru, India",
    care: "Dry clean recommended; hang by hem fold crease bar",
    sizes: ["28", "30", "32", "34", "36"],
    lookNumber: "03",
    description:
      "Tailored with deep double forward pleats and pressed knife creases that hold their line across long travel days. Suspended from an ebonized walnut trouser bar.",
    cameraY: -0.5,
    scale: 1,
    swatches: [
      { code: "espresso", label: "Dark Espresso", hex: "#3f342d", roughness: 0.86, sheen: 0.32 },
      { code: "obsidian", label: "Jet Obsidian", hex: "#1b1b1d", roughness: 0.85, sheen: 0.36 },
      { code: "taupe", label: "Warm Taupe", hex: "#8e8275", roughness: 0.88, sheen: 0.25 },
      { code: "ecru", label: "Stone Ecru", hex: "#cbc4b8", roughness: 0.9, sheen: 0.2 },
    ],
    hotspots: [
      {
        id: "waistband",
        label: "Extended Tab Waistband",
        detail: "Curtain-lined waist keeps shirts smoothly anchored.",
        position: [0.0, -0.26, 0.04],
      },
      {
        id: "crease",
        label: "Permanent Pressed Crease",
        detail: "Continuous vertical line adds length and crisp movement.",
        position: [0.075, -0.58, 0.045],
      },
    ],
  },
  {
    id: "garment-dress-04",
    slug: "champagne-silk-column-dress",
    title: "Bias-Cut Silk Column Dress",
    subtitle: "Liquid 22-momme mulberry charmeuse",
    category: "Evening",
    pricePaise: 2150000,
    mrpPaise: 2450000,
    currency: "INR",
    modelUrl: "/models/dress.glb",
    posterUrl: "/posters/dress.png",
    fabric: "100% 22-momme mulberry silk charmeuse",
    gsm: 95,
    fit: "Fluid bias-cut midi length",
    origin: "Kanchipuram & Mumbai, India",
    care: "Specialist dry clean; store flat or softly folded in cotton bag",
    sizes: ["XS", "S", "M", "L"],
    lookNumber: "04",
    description:
      "Cut strictly on the true 45-degree bias so liquid silk skims the silhouette with subtle sheen under directional light. Finished with rouleau straps and French seams throughout.",
    cameraY: -0.56,
    scale: 1,
    swatches: [
      {
        code: "champagne",
        label: "Aged Champagne",
        hex: "#a88d6b",
        roughness: 0.38,
        sheen: 0.8,
        metalness: 0.08,
      },
      {
        code: "ivory-silk",
        label: "Pearl Ivory",
        hex: "#dcd4c4",
        roughness: 0.36,
        sheen: 0.82,
        metalness: 0.06,
      },
      {
        code: "espresso-silk",
        label: "Cacao Silk",
        hex: "#4b382d",
        roughness: 0.4,
        sheen: 0.78,
        metalness: 0.08,
      },
      {
        code: "obsidian-silk",
        label: "Midnight Onyx",
        hex: "#1f1e21",
        roughness: 0.38,
        sheen: 0.85,
        metalness: 0.1,
      },
    ],
    hotspots: [
      {
        id: "straps",
        label: "Rouleau Silk Straps",
        detail: "Hand-turned 4 mm tubes stitched invisibly into the facing.",
        position: [0.11, -0.2, 0.04],
      },
      {
        id: "drape",
        label: "45° Bias Hem Fluted Fall",
        detail: "Creates subtle vertical shadow waves without added lining weight.",
        position: [0.06, -0.85, 0.095],
      },
    ],
  },
];

export const FREE_SHIPPING_THRESHOLD_PAISE = 199900; // ₹1,999
