// Shared theme tokens for the FlashMarkets app (dark + light).
// Brand purple stays #8a52ff in both themes; everything else flips.
export type Theme = {
  bg: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  inputBg: string;
  greenText: string;
  greenTint: string;
  greenBorder: string;
  redText: string;
  redTint: string;
  redBorder: string;
  gold: string;
  purpleLight: string;
  badgeBg: string;
  chartBg: string;
};

export const PURPLE = "#8a52ff";

export const DARK: Theme = {
  bg: "#0a0a0a",
  card: "#0f0f0f",
  border: "#232323",
  text: "#ffffff",
  muted: "#8291a0",
  inputBg: "#0a0a0a",
  greenText: "#4ade80",
  greenTint: "rgba(39,174,96,0.14)",
  greenBorder: "rgba(39,174,96,0.35)",
  redText: "#f87171",
  redTint: "rgba(229,72,77,0.14)",
  redBorder: "rgba(229,72,77,0.35)",
  gold: "#f5b301",
  purpleLight: "#ae88ff",
  badgeBg: "rgba(0,0,0,0.35)",
  chartBg: "#0a0a0a",
};

export const LIGHT: Theme = {
  bg: "#f4f4f6",
  card: "#ffffff",
  border: "#e3e3ea",
  text: "#141419",
  muted: "#5d6b7c",
  inputBg: "#ffffff",
  greenText: "#15803d",
  greenTint: "rgba(22,163,74,0.12)",
  greenBorder: "rgba(22,163,74,0.35)",
  redText: "#dc2626",
  redTint: "rgba(220,38,38,0.10)",
  redBorder: "rgba(220,38,38,0.35)",
  gold: "#b45309",
  purpleLight: "#7c3aed",
  badgeBg: "rgba(255,255,255,0.45)",
  chartBg: "#f7f7f9",
};
