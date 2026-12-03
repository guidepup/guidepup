import {
  nvda,
  windowsApplicationSession,
  windowsLaunch,
} from "@guidepup/guidepup";
import { join } from "path";

(async () => {
  // Start NVDA before the application so it is listening from the first window.
  // `capture: true` records every phrase, and the "silence" synthesizer keeps
  // the voice quiet while the speech is still captured.
  await nvda.start({
    capture: true,
    settings: { speech: { synth: "silence" } },
  });

  // Launch the Python (Tkinter) application, wait for its window and focus it.
  const app = await windowsLaunch("python", {
    args: [join(__dirname, "app.py")],
    windowTitle: "Guidepup Desktop Example",
  });

  try {
    // A session guards every step: if focus leaves the window, it stops rather
    // than sending keys to another application.
    const session = await windowsApplicationSession(nvda, {
      windowTitle: "Guidepup Desktop Example",
    });

    // Move through the application the way a keyboard user would.
    const { steps, stoppedBy } = await session.walk("Tab", { maximum: 20 });

    console.log(stoppedBy);
    console.log(steps.map(({ phrase }) => phrase));
  } finally {
    // Always clean up, even if a command above throws.
    await app.quit();
    await nvda.stop();
  }
})();
