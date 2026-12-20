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
const linkedRules = stringify([
  { domain, level: 2, id: 'P' },
  { domain, level: 2, id: 'Q' },
  ...rules.map((r, i) => ({
    ...r,
    parentIds: [i % 2 ? 'Q' : 'P'],
    description: i ? r.description : 'One\n\tcontinued',
  })),
]);
const beforeUnloadWarns = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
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

test('Shift-click keeps a block paste at its anchor and leaves the far control untouched', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, linkedRules);
  const names = column(page, 'name');
  await names.first().click();
  await names.nth(1).click({ modifiers: ['Shift'] });
  expect(await selectedIds(page)).toEqual(['A', 'B']);
  await page.evaluate(() => navigator.clipboard.writeText('One\nTwo\n'));
  await page.keyboard.press('ControlOrMeta+v');
  await page.keyboard.press('Escape');
  await names.first().click();
  await page
    .locator('td[data-cell$=":parentIds"] .clear')
    .nth(1)
    .click({ modifiers: ['Shift'] });
  const saved: { id: string; level: number; name: string; parentIds: string[] }[] = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => [r.id, r.name, r.parentIds])).toEqual(
    rules.map((r, i) => [r.id, ['One', 'Two'][i] ?? r.name, [i % 2 ? 'Q' : 'P']]),
  );
});

test('shrinking a selection after Enter moves typing back into the highlighted rows', async ({ page }) => {
  await openSheet(page);
  await selectTwo(page, 'name');
  for (const key of ['Shift+ArrowDown', 'Enter', 'Enter', 'Shift+ArrowUp']) await page.keyboard.press(key);
  expect(await selectedIds(page)).toEqual(['A', 'B']);
  await page.keyboard.type('New');
  const saved: { level: number; name: string }[] = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.name)).toEqual(['New', 'New', 'Rule 2', 'Rule 3', 'Rule 4']);
});

test('cutting and pasting a reversed selection leaves the next row intact', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await column(page, 'name').nth(1).click();
  await page.keyboard.press('Shift+ArrowUp');
  expect(await selectedIds(page)).toEqual(['A', 'B']);
  await page.keyboard.press('ControlOrMeta+x');
  await page.keyboard.press('ControlOrMeta+v');
  const saved: { level: number; name: string }[] = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.name)).toEqual(rules.map((r) => r.name));
});

test('a shorter paste into a reverse selection keeps subsequent typing in the pasted rows', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await column(page, 'name').nth(2).click();
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');
  await page.evaluate(() => navigator.clipboard.writeText('One\nTwo\n'));
  await page.keyboard.press('ControlOrMeta+v');
  expect(await selectedIds(page)).toEqual(['A', 'B']);
  await page.keyboard.type('New');
  await expect(column(page, 'name').nth(2)).toHaveValue('Rule 2');
  await expect(column(page, 'name').first()).toHaveValue('New');
});

test('a pending ID base follows the cursor when its row leaves the selection', async ({ page }) => {
  await openSheet(page);
  await selectTwo(page, 'id');
  for (const key of ['Shift+ArrowDown', 'Enter', 'Enter']) await page.keyboard.press(key);
  await page.keyboard.type('Renamed');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(column(page, 'id').nth(2)).toHaveValue('C');
  await expect(column(page, 'id').nth(1)).toHaveValue('Renamed-B');
  await page.keyboard.type('Base');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.id)).toEqual(['Base-A', 'Base-B', 'C', 'D', 'E']);
});

test('extending an ID selection by Shift-click keeps the preview cancellable', async ({ page }) => {
  await openSheet(page);
  await selectTwo(page, 'id');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Case');
  await column(page, 'id')
    .nth(2)
    .click({ modifiers: ['Shift'] });
  await expect(column(page, 'id').nth(2)).toHaveValue('Case-C');
  await page.keyboard.press('Escape');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.id)).toEqual(rules.map((r) => r.id));
});

test('generated rows cannot take or rewrite a missing parent from the same paste', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, linkedRules);
  await column(page, 'id').last().click();
  await page.evaluate(() => navigator.clipboard.writeText('E\tRule E\tdesc\tP, L3-1\nF\tRule F\tdesc\tL3-2\n'));
  await page.keyboard.press('ControlOrMeta+v');
  const saved: { id: string; parentIds: string[] }[] = parse(await saveMagmaFile(page));
  expect(saved.find((row) => row.id === 'E')?.parentIds).toEqual(['P', 'L3-1']);
  expect(saved.find((row) => row.id === 'F')?.parentIds).toEqual(['L3-2']);
});

test('a discarded percentage character keeps other scores and Redo intact', async ({ page }) => {
  await openSheet(page);
  const fields = column(page, 'implementation');
  await fields.first().fill('80');
  await button(page, 'Undo').click();
  await fields.first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.type('a');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('a');
  await expect(fields.first()).toHaveValue('1');
  await expect(fields.nth(1)).toHaveValue('2');
  await button(page, 'Redo').click();
  await expect(fields.first()).toHaveValue('80');
});

test('leaving a cell and returning on the same row starts a new Undo step', async ({ page }) => {
  await openSheet(page);
  const name = column(page, 'name').first();
  await name.fill('First');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.type('Second');
  await expect(name).toHaveValue('Second');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(name).toHaveValue('First');
});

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
  await openSheet(
    page,
    stringify([
      { ...rules[0], description: 'Description' },
      { ...rules[1], description: rules[0]!.description },
      ...rules.slice(2),
    ]),
  );
  await selectTwo(page, 'description');
  await page.keyboard.press('ControlOrMeta+c');
  await column(page, 'description').nth(2).click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(column(page, 'description').nth(2)).toHaveValue('Description');
  await expect(column(page, 'description').nth(3)).toHaveValue(rules[0]!.description);
  await expect(column(page, 'description').nth(4)).toHaveValue('Keep E');
});

for (const format of ['text/tab-separated-values', 'text/html']) {
  test(`a spreadsheet column in ${format} pastes as rows and skips its header`, async ({ page }) => {
    await openSheet(page);
    const fields = column(page, 'description');
    await fields.first().evaluate((field, type) => {
      const data = new DataTransfer();
      const text = 'Description\r\nFirst\r\nSecond\r\n';
      data.setData('text/plain', text);
      data.setData(
        type,
        type === 'text/html'
          ? '<table><tr><th>Description</th></tr><tr><td>First</td></tr><tr><td>Second</td></tr></table>'
          : text,
      );
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, format);
    await expect(fields.first()).toHaveValue('First');
    await expect(fields.nth(1)).toHaveValue('Second');
    await expect(fields.nth(2)).toHaveValue('Keep C');
  });
}

test('pasting indented prose at the caret preserves neighboring descriptions and parent links', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, linkedRules);
  const fields = column(page, 'description');
  await fields.first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await fields.nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+v');
  const saved: { id: string; description: string; parentIds: string[] }[] = parse(await saveMagmaFile(page));
  expect(saved.find((row) => row.id === 'B')).toMatchObject({
    description: 'Keep BOne\n\tcontinued',
    parentIds: ['Q'],
  });
  expect(saved.find((row) => row.id === 'C')).toMatchObject({ description: 'Keep C', parentIds: ['P'] });
});

test('pasting IDs replaces a pending rename and moves the children once', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, linkedRules, 'L2');
  await selectTwo(page, 'id');
  await page.keyboard.type('Foo');
  await page.keyboard.press('ControlOrMeta+a');
  await page.evaluate(() => navigator.clipboard.writeText('X\nY\n'));
  await page.keyboard.press('ControlOrMeta+v');
  const saved: { level: number; id: string; parentIds: string[] }[] = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 2).map((r) => r.id)).toEqual(['X', 'Y']);
  expect(saved.filter((r) => r.level === 3).map((r) => r.parentIds)).toEqual([['X'], ['Y'], ['X'], ['Y'], ['X']]);
  await button(page, 'Undo').click();
  await expect(column(page, 'id').first()).toHaveValue('P');
  await expect(column(page, 'id').nth(1)).toHaveValue('Q');
});

test('deleting selected parents cancels their pending rename and Undo restores all links', async ({ page }) => {
  await openSheet(page, linkedRules, 'L2');
  await selectTwo(page, 'id');
  await page.keyboard.type('Foo');
  await expect(column(page, 'id').nth(1)).toHaveValue('Foo-B');
  await button(page, 'Delete 2 use cases').click();
  await expect(column(page, 'id')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Undo').click();
  await expect(column(page, 'id').first()).toHaveValue('P');
  await expect(column(page, 'id').nth(1)).toHaveValue('Q');
  const saved: { level: number; parentIds: string[] }[] = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.parentIds)).toEqual([['P'], ['Q'], ['P'], ['Q'], ['P']]);
});

test('the preview and Save follow changes to the selection while typing an ID', async ({ page }) => {
  await openSheet(page);
  await selectTwo(page, 'id');
  await page.keyboard.type('Foo');
  const ids = column(page, 'id');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(ids.nth(1)).toHaveValue('B');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(ids.nth(2)).toHaveValue('Foo-C');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(ids.nth(2)).toHaveValue('C');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.id)).toEqual(['C', 'D', 'E', 'Foo-A', 'Foo-B']);
});

test('a bulk rename matching the first ID warns before leaving and can be undone before commit', async ({ page }) => {
  await openSheet(page);
  await column(page, 'name').first().fill('Previous edit');
  await saveMagmaFile(page);
  await button(page, 'I have the file').click();
  expect(await beforeUnloadWarns(page)).toBe(false);
  await selectTwo(page, 'id');
  await page.keyboard.type('A');
  await expect(column(page, 'id').nth(1)).toHaveValue('A-B');
  expect(await beforeUnloadWarns(page)).toBe(true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(column(page, 'id').nth(1)).toHaveValue('B');
  await expect(column(page, 'name').first()).toHaveValue('Previous edit');
  expect(await beforeUnloadWarns(page)).toBe(false);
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
    await openSheet(page, linkedRules, 'L2');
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
    expect(rows.filter((row) => row.level === 3).map((row) => row.parentIds)).toEqual(
      rules.map((_, i) => [`${base}-${i % 2 ? 'B' : 'A'}`]),
    );
  });
}

test('confirming the latest download keeps later edits unsaved, including after navigation', async ({ page }) => {
  await openSheet(page);
  const name = column(page, 'name').first();
  await name.fill('First export');
  await saveMagmaFile(page);
  await name.fill('Second export');
  const latest: typeof rules = parse(await saveMagmaFile(page));
  expect(latest.find((row) => row.id === 'A')?.name).toBe('Second export');
  await name.fill('Later edit');
  await page.getByRole('link', { name: 'DeTT&CT', exact: true }).click();
  await page.getByRole('link', { name: 'MaGMa', exact: true }).click();
  await button(page, 'I have the file').click();
  expect(await beforeUnloadWarns(page)).toBe(true);
  await button(page, 'Undo').click();
  await expect(name).toHaveValue('Second export');
  expect(await beforeUnloadWarns(page)).toBe(false);
});

test('sorting the YAML on export preserves a parent weight at the rounding boundary', async ({ page }) => {
  const cases = [
    { domain, level: 2, id: 'P' },
    ...[48, 51, 79, 50].map((visibility, i) => ({
      domain,
      level: 3,
      id: 'DABC'[i],
      parentIds: ['P'],
      visibility,
      implementation: 85,
      effectiveness: 90,
    })),
  ];
  await openSheet(page, stringify(cases), 'L2');
  const weight = page.locator('td[data-cell$=":weight"]');
  await expect(weight).toHaveText('43.61');
  const file = await saveMagmaFile(page);
  await openSheet(page, file, 'L2');
  await expect(weight).toHaveText('43.61');
  expect(await saveMagmaFile(page)).toBe(file);
});

test('Save explains an empty workspace without downloading a file or marking a deletion saved', async ({ page }) => {
  await openSheet(page, stringify([rules[0]]));
  await page.locator('.remove-button').first().click();
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await button(page, 'Save MaGMa YAML').click();
  await expect(page.getByRole('dialog')).toContainText('No use cases to save');
  expect(downloads).toEqual([]);
  expect(await beforeUnloadWarns(page)).toBe(true);
});

test('single percentage pastes validate before any change, including selected rows', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  const fields = column(page, 'implementation');
  for (const value of ['-5%', '125%\r\n', '1e2', 'N/A']) {
    await fields.first().click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.evaluate((text) => navigator.clipboard.writeText(text), value);
    await page.keyboard.press('ControlOrMeta+v');
    await expect(page.getByRole('dialog')).toContainText('Nothing pasted');
    await button(page, 'OK').click();
    await expect(fields.first()).toHaveValue('1');
    await expect(button(page, 'Undo')).toBeDisabled();
  }
  await selectTwo(page, 'implementation');
  await page.evaluate(() => navigator.clipboard.writeText('72,5%\r\n'));
  await page.keyboard.press('ControlOrMeta+v');
  expect(
    (parse(await saveMagmaFile(page)) as typeof rules)
      .filter((row) => row.level === 3)
      .map((row) => row.implementation),
  ).toEqual([72.5, 72.5, 3, 4, 5]);
});

test('moving percentages and indented notes preserves their contents through undo, redo and reload', async ({
  page,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  const note = '\tline one\nline two\n';
  await column(page, 'description').first().fill(note);
  await column(page, 'implementation').first().fill('.5');
  await column(page, 'implementation').nth(1).fill('2.');
  for (const field of ['description', 'implementation'] as const) {
    await selectTwo(page, field);
    await page.keyboard.press('ControlOrMeta+x');
    await column(page, field).nth(2).click();
    await page.keyboard.press('ControlOrMeta+v');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(column(page, field).nth(2)).toHaveValue(String(rules[2]![field]));
    await page.keyboard.press('ControlOrMeta+Shift+z');
  }
  await openSheet(page, await saveMagmaFile(page));
  await expect(column(page, 'description').nth(2)).toHaveValue(note);
  await expect(column(page, 'description').nth(3)).toHaveValue('Keep B');
  await expect(column(page, 'implementation').nth(2)).toHaveValue('0.5');
  await expect(column(page, 'implementation').nth(3)).toHaveValue('2');
});

test('cutting and restoring an imported parent cell preserves every link and score', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const data = parse(linkedRules);
  data[2].parentIds = ['P', 'Q'];
  const load = async (text: string) => {
    await page.goto('/magma');
    await expect(button(page, 'Load MaGMa YAML')).toBeEnabled();
    await page
      .locator('#importYamlFile')
      .setInputFiles({ name: 'parents.yaml', mimeType: 'text/yaml', buffer: Buffer.from(text) });
    await expect(page.getByRole('dialog')).toContainText('2 parents');
    await button(page, 'OK').click();
    await button(page, 'L3').click();
  };
  await load(stringify(data));
  const before = await saveMagmaFile(page);
  await page.locator('td[data-cell$=":parentIds"] .current').first().focus();
  await page.keyboard.press('ControlOrMeta+x');
  await page.keyboard.press('ControlOrMeta+v');
  const after = await saveMagmaFile(page);
  expect(parse(after)).toEqual(parse(before));
  await load(after);
  expect(parse(await saveMagmaFile(page))).toEqual(parse(before));
});

test('a rejected range at the end of the sheet preserves Redo and creates no rows or Undo action', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await column(page, 'name').first().fill('Previous edit');
  await button(page, 'Undo').click();
  await column(page, 'implementation').last().click();
  await page.evaluate(() => navigator.clipboard.writeText('bad\n-99%\n'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByRole('dialog')).toContainText('Nothing pasted');
  await button(page, 'OK').click();
  await expect(page.locator('.undoable-notice')).toHaveCount(0);
  await expect(column(page, 'id')).toHaveCount(rules.length);
  await expect(button(page, 'Undo')).toBeDisabled();
  await button(page, 'Redo').click();
  await expect(column(page, 'name').first()).toHaveValue('Previous edit');
});

test('a later edit dismisses a deletion notice and identical pastes have no Undo action', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await page.locator('.remove-button').first().click();
  await expect(page.locator('.undoable-notice')).toBeVisible();
  await column(page, 'name').first().fill('Changed');
  await expect(page.locator('.undoable-notice')).toBeHidden({ timeout: 1500 });
  await column(page, 'name').nth(1).click();
  await page.evaluate(() => navigator.clipboard.writeText('Rule 2\nRule 3\n'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.undoable-notice')).toHaveCount(0);
  await expect(column(page, 'name').first()).toHaveValue('Changed');
});

test('a standalone TSV cell without a plain-text fallback pastes into a description', async ({ page }) => {
  await openSheet(page);
  const note = column(page, 'description').first();
  await note.selectText();
  await note.evaluate((field) => {
    const data = new DataTransfer();
    data.setData('text/tab-separated-values', 'One cell');
    field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(note).toHaveValue('One cell');
});

test('a pasted ID can be undone and redone before leaving the field', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  const id = column(page, 'id').first();
  await id.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.evaluate(() => navigator.clipboard.writeText('NewID\r\n'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(id).toHaveValue('NewID');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(id).toHaveValue('A');
  expect(await beforeUnloadWarns(page)).toBe(false);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(id).toHaveValue('NewID');
  await page.keyboard.press('Enter');
  await button(page, 'Undo').click();
  await expect(id).toHaveValue('A');
});

test('pasting technique and override together preserves manual visibility', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, stringify(rules.map((r) => ({ ...r, visibility: 73, implementation: 100 }))));
  const picker = page.locator('td[data-cell$=":attackTechniqueId"] .current');
  await picker.first().focus();
  await page.evaluate(() =>
    navigator.clipboard.writeText('T1059\tyes\nT1059\tyes\t125%\nT1059\tyes\t45%\nT1059\tno\t89%'),
  );
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.swal2-toast')).toContainText('125%');
  const saved = await saveMagmaFile(page);
  await openSheet(page, saved);
  await picker.first().focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ControlOrMeta+x');
  await page.keyboard.press('ControlOrMeta+v');
  const result: { level: number; visibility: number; weight: number }[] = parse(await saveMagmaFile(page));
  expect(result.filter((r) => r.level === 3).map((r) => [r.visibility, r.weight])).toEqual([
    [73, 73],
    [73, 73],
    [45, 45],
    [0, 0],
    [73, 73],
  ]);
});

test('Undo and Redo follow the order of committed edits and an unfinished ID', async ({ page }) => {
  await openSheet(page);
  const name = column(page, 'name').first();
  const id = column(page, 'id').nth(1);
  await name.fill('First');
  await id.fill('Second');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(name).toHaveValue('Rule 0');
  await expect(id).toHaveValue('B');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(name).toHaveValue('First');
  await expect(id).toHaveValue('B');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(id).toHaveValue('Second');
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.find((r) => r.id === 'A')?.name).toBe('First');
  expect(saved.find((r) => r.id === 'Second')?.name).toBe('Rule 1');
});

test('a rejected ID block keeps the rename, and copying pending IDs uses the preview', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await selectTwo(page, 'id');
  await page.keyboard.type('New');
  await page.keyboard.press('ControlOrMeta+c');
  expect((await page.evaluate(() => navigator.clipboard.readText())).trim().split(/\r?\n/)).toEqual(['New-A', 'New-B']);
  await page.evaluate(() => navigator.clipboard.writeText('bad id\nnone\n'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.getByRole('dialog')).toContainText('Nothing pasted');
  await button(page, 'OK').click();
  const saved: typeof rules = parse(await saveMagmaFile(page));
  expect(saved.filter((r) => r.level === 3).map((r) => r.id)).toEqual(['C', 'D', 'E', 'New-A', 'New-B']);
});

test('equivalent percentages and identical text leave Redo intact', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page);
  await column(page, 'name').first().fill('Restore me');
  await button(page, 'Undo').click();
  for (const [field, text] of [
    ['implementation', '1'],
    ['implementation', '1%\n2%\n'],
    ['description', 'Keep B'],
  ] as const) {
    const target = column(page, field).nth(field === 'description' ? 1 : 0);
    await target.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.evaluate((value) => navigator.clipboard.writeText(value), text);
    await page.keyboard.press('ControlOrMeta+v');
    await expect(button(page, 'Redo')).toBeEnabled();
    await expect(button(page, 'Undo')).toBeDisabled();
  }
  await button(page, 'Redo').click();
  await expect(column(page, 'name').first()).toHaveValue('Restore me');
});

test('pasting the original IDs cancels the draft without changing child links', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, linkedRules, 'L2');
  const before = await saveMagmaFile(page);
  await selectTwo(page, 'id');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.type('New');
  await expect(column(page, 'id').nth(1)).toHaveValue('New-B');
  await page.keyboard.press('ControlOrMeta+v');
  expect(await saveMagmaFile(page)).toBe(before);
  await expect(button(page, 'Undo')).toBeDisabled();
});

test('Redo restores a pending ID after the row itself was undone', async ({ page }) => {
  await openSheet(page);
  await button(page, '+ Add use case').click();
  await column(page, 'id').last().fill('Restore');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(column(page, 'id')).toHaveCount(rules.length);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(column(page, 'id').last()).toHaveValue('Restore');
  await openSheet(page, await saveMagmaFile(page));
  await expect(column(page, 'id').last()).toHaveValue('Restore');
});

test('cutting and pasting blank impacts preserves omitted fields and Redo', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSheet(page, stringify(['A', 'B'].map((id) => ({ id, level: 1, domain }))), 'L1');
  const before = await saveMagmaFile(page);
  await column(page, 'name').last().fill('Restore me');
  await button(page, 'Undo').click();
  await column(page, 'inImpact').last().click();
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('ControlOrMeta+x');
  await page.keyboard.press('Escape');
  await column(page, 'inImpact').nth(2).click();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(button(page, 'Redo')).toBeEnabled();
  expect(await beforeUnloadWarns(page)).toBe(false);
  expect(await saveMagmaFile(page)).toBe(before);
  await button(page, 'Redo').click();
  await expect(column(page, 'name').last()).toHaveValue('Restore me');
});

test('unchanged lettered IDs and an empty L1 delete leave an earlier Redo available', async ({ page }) => {
  await openSheet(page, stringify(['Rule-A', 'Rule-B'].map((id) => ({ id, domain, level: 3 }))));
  await column(page, 'name').first().fill('Previous edit');
  await button(page, 'Undo').click();
  for (const finish of ['Enter', 'ControlOrMeta+z']) {
    await selectTwo(page, 'id');
    await page.keyboard.type('Rule');
    await page.keyboard.press(finish);
    await expect(button(page, 'Undo')).toBeDisabled();
    await expect(button(page, 'Redo')).toBeEnabled();
  }
  await button(page, 'L1').click();
  await button(page, 'Delete all use cases of this sheet').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Redo').click();
  await expect(column(page, 'name').first()).toHaveValue('Previous edit');
});
