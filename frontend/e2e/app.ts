import { expect, test, type Page } from '@playwright/test';

// Every test fails on an error in the browser console. Warnings are shown, but do not fail the test.
export function checkBrowserErrors() {
  let consoleErrors: string[];
  test.beforeEach(({ page }) => {
    consoleErrors = [];
    page.on('pageerror', (error) => consoleErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      } else if (message.type() === 'warning') {
        console.log(`Console warning: ${message.text()}`);
      }
    });
  });
  test.afterEach(() => {
    expect(consoleErrors, 'errors in the browser console').toEqual([]);
  });
}

export async function loadMagmaFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.locator('#importYamlFile').setInputFiles(file);
  await expect(page.locator('.swal2-container').getByText('MaGMa file loaded:')).toBeVisible();
}

export async function saveMagmaFile(page: Page): Promise<string> {
  const download = page.waitForEvent('download');
  await page.getByText('Save MaGMa YAML').click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}
