export interface Palette {
  skyTop: string;
  skyLow: string;
  ground: string;
  rock: string;
  plant: string;
  moon: string;
  light: string;
  signal: string;
}

export type Theme = "dark" | "light";

/** Each planet has its own night and its own day. */
export const PALETTES: Record<string, Record<Theme, Palette>> = {
  a: {
    dark: {
      skyTop: "#07070d", skyLow: "#3a2f7a", ground: "#2b2550", rock: "#3a3368", plant: "#39d6e0",
      moon: "#8b7ff5", light: "#cfc8ff", signal: "#6ff0f8",
    },
    light: {
      skyTop: "#b9c4f5", skyLow: "#fbeef0", ground: "#c9bce8", rock: "#a99bd2", plant: "#2a9fb0",
      moon: "#efeaff", light: "#ffffff", signal: "#4a3fc0",
    },
  },
  b: {
    dark: {
      skyTop: "#060b0d", skyLow: "#7a3a2c", ground: "#4a2420", rock: "#613028", plant: "#ffb454",
      moon: "#ffa27a", light: "#ffdcc8", signal: "#ffd27a",
    },
    light: {
      skyTop: "#bfe3e0", skyLow: "#fff1dc", ground: "#ecbf9f", rock: "#cf9a7c", plant: "#c4602c",
      moon: "#fff6ea", light: "#ffffff", signal: "#a8401c",
    },
  },
  // Planets grown in the visitor's own browser.
  new: {
    dark: {
      skyTop: "#050d0d", skyLow: "#1d5c58", ground: "#143c3c", rock: "#1f5250", plant: "#e58bff",
      moon: "#7de0c8", light: "#d2fff2", signal: "#f0b3ff",
    },
    light: {
      skyTop: "#a9d8ee", skyLow: "#f0fbee", ground: "#a5d3bd", rock: "#7fb39e", plant: "#a34fc4",
      moon: "#f4fff8", light: "#ffffff", signal: "#8a2bb0",
    },
  },
};

export const CRYSTAL_COLOURS = ["#ff5436", "#ffc21f", "#45cf72", "#2f9dff", "#a463ff"] as const;
