import { readFileSync } from "node:fs";
import { Planet, type PlanetInfo } from "../src/planets";

const root = new URL("../public/planets/", import.meta.url);

export const planets = (JSON.parse(readFileSync(new URL("index.json", root), "utf8")) as PlanetInfo[]).map(
  (info) => new Planet(info, new Uint8Array(readFileSync(new URL(`${info.id}.bin`, root))).buffer),
);
