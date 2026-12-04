import type { HubSection } from "@/components/hub/overview-view";

const SECTIONS: readonly HubSection[] = ["overview", "todos", "work", "finances", "gym", "health"];

/** The section a notification link points at, such as "/?tab=work". */
export function sectionFromUrl(url: string, base = "https://life-hub.invalid"): HubSection | null {
  try {
    const tab = new URL(url, base).searchParams.get("tab");
    return SECTIONS.find((section) => section === tab) ?? null;
  } catch {
    return null;
  }
}
