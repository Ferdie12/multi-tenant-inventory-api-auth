import { createApp } from "./application/web";
import { shutdownApplication, startApplication } from "./application/lifecycle";
import { startupFailureMessage } from "./application/startup-error";

const port = Number(process.env.PORT ?? 3000);

void startApplication({
  listen: () =>
    createApp().listen(port, () => {
      console.log(`Inventory API listening on port ${port}`);
    }),
})
  .then((server) => {
    const shutdown = () => {
      void shutdownApplication({ server }).catch(() => {
        console.error("[shutdown] failed to close runtime dependencies");
        process.exitCode = 1;
      });
    };

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  })
  .catch((error: unknown) => {
    console.error(startupFailureMessage(error));
    process.exitCode = 1;
  });
