export type SkinCategory =
  | "Knives"
  | "Gloves"
  | "Rifles"
  | "Pistols"
  | "SMGs"
  | "Heavy"
  | "Cases"
  | "Stickers"
  | "Other";

export interface SkinClassification {
  category: SkinCategory;
  weapon: string;
  finish: string;
  isStatTrak: boolean;
  isSouvenir: boolean;
  isSpecial: boolean;
}

const RIFLES = [
  "AK-47",
  "AWP",
  "M4A1-S",
  "M4A4",
  "AUG",
  "SG 553",
  "FAMAS",
  "Galil AR",
  "SSG 08",
  "SCAR-20",
  "G3SG1",
];

const PISTOLS = [
  "USP-S",
  "Glock-18",
  "Desert Eagle",
  "P250",
  "Five-SeveN",
  "Tec-9",
  "CZ75-Auto",
  "Dual Berettas",
  "P2000",
  "R8 Revolver",
];

const SMGS = ["MP9", "MAC-10", "MP7", "MP5-SD", "UMP-45", "P90", "PP-Bizon"];

const HEAVY = ["Nova", "XM1014", "MAG-7", "Sawed-Off", "M249", "Negev"];

function stripTags(name: string): string {
  return name
    .replace(/^★\s*/u, "")
    .replace(/^StatTrak™\s*/u, "")
    .replace(/^Souvenir\s*/u, "")
    .trim();
}

function matchWeapon(base: string, list: string[]): string | null {
  for (const weapon of list) {
    if (base === weapon || base.startsWith(`${weapon} |`) || base.startsWith(`${weapon}|`)) {
      return weapon;
    }
  }
  return null;
}

/** Parse a Steam market_hash_name into category / weapon / finish flags. */
export function classifySkin(marketHashName: string): SkinClassification {
  const raw = marketHashName.trim();
  const isSpecial = raw.startsWith("★");
  const isStatTrak = /StatTrak™/u.test(raw);
  const isSouvenir = /\bSouvenir\b/u.test(raw);
  const cleaned = stripTags(raw);

  if (/ gloves\b/i.test(cleaned) || /^Sport Gloves|^Driver Gloves|^Hand Wraps|^Moto Gloves|^Specialist Gloves|^Broken Fang Gloves|^Hydra Gloves/i.test(cleaned)) {
    const finish = cleaned.includes("|") ? cleaned.split("|").slice(1).join("|").trim() : cleaned;
    return {
      category: "Gloves",
      weapon: cleaned.split("|")[0]?.trim() || "Gloves",
      finish: finish.replace(/\s*\([^)]*\)\s*$/, "").trim(),
      isStatTrak,
      isSouvenir,
      isSpecial: true,
    };
  }

  if (isSpecial || /\bKnife\b|\bKarambit\b|\bBayonet\b|\bShadow Daggers\b|\bTalon\b|\bNavaja\b|\bStiletto\b|\bUrsus\b|\bSkeleton\b|\bNomad\b|\bSurvival\b|\bParacord\b|\bClassic Knife\b|\bKukri\b/i.test(cleaned)) {
    const weapon = cleaned.split("|")[0]?.trim() || "Knife";
    const finish = cleaned.includes("|")
      ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
      : "";
    return { category: "Knives", weapon, finish, isStatTrak, isSouvenir, isSpecial: true };
  }

  if (/\bSticker\b/i.test(cleaned)) {
    return {
      category: "Stickers",
      weapon: "Sticker",
      finish: cleaned.replace(/^Sticker \|\s*/i, "").trim(),
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  if (/\b(Case|Capsule|Package|Package)\b/i.test(cleaned) && !cleaned.includes("|")) {
    return {
      category: "Cases",
      weapon: cleaned,
      finish: "",
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  const rifle = matchWeapon(cleaned, RIFLES);
  if (rifle) {
    return {
      category: "Rifles",
      weapon: rifle,
      finish: cleaned.includes("|")
        ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
        : "",
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  const pistol = matchWeapon(cleaned, PISTOLS);
  if (pistol) {
    return {
      category: "Pistols",
      weapon: pistol,
      finish: cleaned.includes("|")
        ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
        : "",
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  const smg = matchWeapon(cleaned, SMGS);
  if (smg) {
    return {
      category: "SMGs",
      weapon: smg,
      finish: cleaned.includes("|")
        ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
        : "",
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  const heavy = matchWeapon(cleaned, HEAVY);
  if (heavy) {
    return {
      category: "Heavy",
      weapon: heavy,
      finish: cleaned.includes("|")
        ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
        : "",
      isStatTrak,
      isSouvenir,
      isSpecial: false,
    };
  }

  const weapon = cleaned.includes("|") ? cleaned.split("|")[0]!.trim() : cleaned;
  const finish = cleaned.includes("|")
    ? cleaned.split("|").slice(1).join("|").trim().replace(/\s*\([^)]*\)\s*$/, "").trim()
    : "";
  return {
    category: "Other",
    weapon,
    finish,
    isStatTrak,
    isSouvenir,
    isSpecial: false,
  };
}
