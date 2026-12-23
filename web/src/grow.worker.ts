// Raises a new pair off the main thread and reports on it a few times a second.

import { newborn, PLAN, practise, SHAPE, Trainer, type Nets } from "./learn";
import { seeded } from "./game";

export interface Report {
  step: number;
  nets: Nets;
}

onmessage = (event: MessageEvent<number>) => {
  const random = seeded(event.data);
  const trainer = new Trainer(newborn(SHAPE, random), SHAPE);
  const report = () => postMessage({ step: trainer.step, nets: trainer.nets } satisfies Report);
  report();
  let last = performance.now();
  while (trainer.step < PLAN.steps) {
    practise(trainer, random);
    if (performance.now() - last > 300) {
      report();
      last = performance.now();
    }
  }
  report();
};
