import { expect, test, type Page } from '@playwright/test';
import { parse, stringify } from 'yaml';
import { checkBrowserErrors, loadMagmaFile, saveMagmaFile } from './app';

checkBrowserErrors();

const domain = 'enterprise-attack';
const rules = Array.from('ABCDE', (id, index) => ({
  domain,
  level: 3,
  id,
  name: `Rule ${index}`,
  description: index ? `Keep ${id}` : 'One\nTwo "quoted"',
  implementation: index + 1,
  visibility: 100,
  effectiveness: 100,
  dataSource: index ? '' : 'Firewall',
}));
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const column = (page: Page, field: string) => page.locator(`tbody td[data-cell$=":${field}"] :is(textarea,input)`);
const openSheet = async (page: Page, text = stringify(rules), tab = 'L3') => {
  await page.goto('/magma');
  await expect(button(page, 'Load MaGMa YAML')).toBeEnabled();
  await loadMagmaFile(page, { name: 'rules.yaml', mimeType: 'text/yaml', buffer: Buffer.from(text) });
  await button(page, tab).click();
};
async function selectTwo(page: Page, field: string) {
  await column(page, field).first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('td.cell-selected')).toHaveCount(2);
}
const selectedIds = (page: Page) =>
  page
    .locator('tr:has(td.cell-selected) textarea[data-field="id"]')
    .evaluateAll((fields) => fields.map((field) => (field as HTMLTextAreaElement).value));

for (const [sort, field, text] of [
  ['Implementation', 'implementation', '99'],
  ['Weight', 'implementation', '99'],
  ['Use Case Name', 'name', 'Zero'],
] as const) {
  test(`editing two rules sorted by ${sort} keeps the same targets through undo, redo and reload`, async ({ page }) => {
    await openSheet(page);
    await button(page, sort).click();
    await selectTwo(page, field);
    for (const char of text) {
      await page.keyboard.type(char);
      expect(await selectedIds(page)).toEqual(['A', 'B']);
    }
    await page.keyboard.press('ControlOrMeta+z');
    await expect(column(page, field).first()).toHaveValue(String(rules[0]![field]));
    await page.keyboard.press('ControlOrMeta+Shift+z');
    const saved = await saveMagmaFile(page);
    await openSheet(page, saved);
    const values = await column(page, field).evaluateAll((fields) => fields.map((f) => (f as HTMLInputElement).value));
    expect(values).toEqual(rules.map((row, i) => (i < 2 ? text : String(row[field]))));
  });
}

test('cut after a sorted paste only clears the pasted rows', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await button(page, 'Implementation').click();
  await column(page, 'implementation').first().click();
  await page.evaluate(() => navigator.clipboard.writeText('95\n94\n'));
  await page.keyboard.press('ControlOrMeta+v');
  expect(await selectedIds(page)).toEqual(['A', 'B']);
  await page.keyboard.press('ControlOrMeta+x');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.implementation)).toEqual([0, 0, 3, 4, 5]);
});

for (const [field, selected] of [
  ['description', true],
  ['description', false],
  ['dataSource', false],
] as const) {
  test(`copying ${selected ? 'selected text' : 'a whole cell'} in ${field} preserves only its content`, async ({
    page,
  }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await openSheet(page);
    const fields = column(page, field);
    await fields.first().click();
    if (selected) await page.keyboard.press('ControlOrMeta+a');
    else await fields.first().evaluate((input) => (input as HTMLTextAreaElement).setSelectionRange(1, 1));
    await page.keyboard.press('ControlOrMeta+c');
    await fields.nth(1).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+v');
    const saved: typeof rules = parse(await saveMagmaFile(page));
    expect(saved.filter((r) => r.level === 3).map((r) => r[field])).toEqual(
      rules.map((r, i) => (i === 1 ? rules[0]![field] : r[field])),
    );
  });
}

test('copying a column of descriptions still pastes a block, including multiline cells', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await selectTwo(page, 'description');
  await page.keyboard.press('ControlOrMeta+c');
  await column(page, 'description').nth(2).click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(column(page, 'description').nth(2)).toHaveValue(rules[0]!.description);
  await expect(column(page, 'description').nth(3)).toHaveValue('Keep B');
  await expect(column(page, 'description').nth(4)).toHaveValue('Keep E');
});

test('a single pasted ID commits when the field loses focus', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await page.evaluate(() => navigator.clipboard.writeText('FromExcel\r\n'));
  await column(page, 'id').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+v');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.id)).toEqual(['B', 'C', 'D', 'E', 'FromExcel']);
});

for (const base of ['U', 'P']) {
  test(`clicking Save commits the previewed ${base} IDs and updates their children in one step`, async ({ page }) => {
    const parents = ['P', 'Q'].map((id) => ({ domain, level: 2, id }));
    await openSheet(
      page,
      stringify([...parents, ...rules.slice(0, 2).map((r, i) => ({ ...r, parentIds: [parents[i]!.id] }))]),
      'L2',
    );
    await selectTwo(page, 'id');
    await page.keyboard.type(base);
    await expect(column(page, 'id').nth(1)).toHaveValue(`${base}-B`);
    const saved = await saveMagmaFile(page);
    await button(page, 'Undo').click();
    await expect(column(page, 'id').nth(1)).toHaveValue('Q');
    await openSheet(page, saved, 'L2');
    await expect(column(page, 'id').first()).toHaveValue(`${base}-A`);
    await expect(column(page, 'id').nth(1)).toHaveValue(`${base}-B`);
    const rows: { level: number; parentIds: string[] }[] = parse(saved);
    expect(rows.filter((row) => row.level === 3).map((row) => row.parentIds)).toEqual([[`${base}-A`], [`${base}-B`]]);
  });
}

test('Save explains an empty workspace without downloading a file or marking a deletion saved', async ({ page }) => {
  await openSheet(page, stringify([rules[0]]));
  await page.locator('.remove-button').first().click();
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await button(page, 'Save MaGMa YAML').click();
  await expect(page.getByRole('dialog')).toContainText('No use cases to save');
  expect(downloads).toEqual([]);
  expect(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))).toBe(true);
});
