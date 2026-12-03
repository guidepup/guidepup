# Hello NVDA Desktop

A basic example demonstrating control of NVDA against a desktop application, here a Python (Tkinter) window. The same approach works for any Windows desktop application, such as Electron, Qt or WPF.

Run this example with:

```bash
cd ./examples/hello-nvda-desktop
npx ts-node ./index.ts
```

## How it works

1. `nvda.start()` starts NVDA.
2. `windowsLaunch(executable, { args, windowTitle })` launches the application, waits for a window whose title contains `windowTitle`, and brings it to the foreground.
3. NVDA commands such as `nvda.press("Tab")` then act on the focused application, and `nvda.spokenPhraseLog()` returns what NVDA said.
4. `app.quit()` closes the application and the processes it started.

To focus a window of an application that is already running, use `windowsFocus({ windowTitle })` or `windowsFocus({ processId })`.

> Note: please ensure you have set up the [NVDA prerequisites](https://www.guidepup.dev/docs/guides/environment) before running this example, and that Python 3 is available on your `PATH`.
