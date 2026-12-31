# Playwright NVDA

An example demonstrating using Guidepup for testing NVDA automation with [Playwright](https://playwright.dev/).

Before running this example, follow the [machine setup guide](https://www.guidepup.dev/docs/guides/machine-setup).

On Windows, turn off Num Lock before running the text area test. With Num Lock on, `nvda.type()` can enter the correct text while `nvda.spokenPhraseLog()` shows "num lock on" in place of individual characters. This example uses `capture: "initial"`, so only the first announcement for each character is recorded.

Run this example's test with:

```bash
# Once on your machine
npx @guidepup/setup setup

# In the root directory:
npm ci
npx @guidepup/setup install

# Then in the example directory:
cd ./examples/playwright-nvda
npm ci
npm rebuild ffmpeg-static --ignore-scripts=false
npm run browsers
npm run test
```

## Test flow

1. The test launches the browser using Playwright
2. Navigates to the Guidepup website
3. Moves through the website using NVDA controlled by Guidepup

## See also

Check out the dedicated [`@guidepup/playwright`](https://github.com/guidepup/guidepup-playwright) module for seamless Guidepup integration with Playwright.
