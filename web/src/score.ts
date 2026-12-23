import { ALL, deal, seeded } from "./game";
import { argmax, type Explorer, type Scout } from "./net";

/** Share of games won, played greedily on a fixed set of deals. */
export function winning(scout: Scout, explorer: Explorer, games = 3000): number {
  const table = ALL.map((id) => explorer.scores(scout.say(id)));
  const random = seeded(77);
  let won = 0;
  for (let i = 0; i < games; i++) {
    const { scene, target } = deal(random);
    const row = table[scene[target]!]!;
    if (argmax(scene.map((id) => row[id]!)) === target) won++;
  }
  return won / games;
}
