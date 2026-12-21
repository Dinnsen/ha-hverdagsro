/* Hverdagsro – where a robot is, shared without an import cycle (0.74.0).
   hv-rplus.js fills it in: has(ctx, entity) = the robot tells where it is (a Roomba+ tracker with x/y), ents(ctx) =
   those robots, tick(ctx) = draw every robot placeholder now. hv-house.js and hv-iso.js only leave placeholders
   (<g class="rp-live" data-live data-e="…">); the moving robot and its trail are drawn into them by hv-rplus.js. */
export const RL = { has: null, ents: null, tick: null };
export const setRobotLive = (fns) => Object.assign(RL, fns);
