import { app } from "./app.js";
import { db, env } from "./core.js";
import { expireReservations } from "./orders.js";

const server = app.listen(env.PORT, () =>
  console.info("Mona Art API listening on " + env.PORT),
);
let pendingSweep: Promise<void> | undefined;
function sweep() {
  pendingSweep ??= expireReservations()
    .catch(() =>
      console.error(JSON.stringify({ event: "reservation_sweep_failed" })),
    )
    .finally(() => {
      pendingSweep = undefined;
    });
}
const timer = setInterval(sweep, 60000);
timer.unref();
sweep();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    clearInterval(timer);
    server.close(async () => {
      await pendingSweep;
      await db.$disconnect();
    });
  });
