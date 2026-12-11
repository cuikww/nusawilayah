import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// The map's boundaries come from jsDelivr in production; tests serve the locally built @nusawilayah/geo-data instead.
const GEO = new URL('../../../packages/geo-data/dist/', import.meta.url);
test.beforeEach(async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/npm/@nusawilayah/geo-data@*/dist/**', async (route) => {
    const path = new URL(route.request().url()).pathname.split('/dist/')[1];
    await route.fulfill({ contentType: 'application/json', body: await readFile(new URL(path, GEO)) });
  });
});

test('playground: options change the picker, output and code', async ({ page }) => {
  await page.goto('/');
  const demo = page.locator('[data-nw-picker]');
  await demo.getByLabel('Provinsi').selectOption('51');
  await demo.getByLabel('Kabupaten/Kota').selectOption('51.03');
  await expect(page.getByTestId('output')).toContainText('"nama": "Kabupaten Badung"');

  await page.getByLabel('Label bahasa Inggris').check();
  await page.getByRole('radio', { name: 'Cari' }).check();
  await expect(page.getByTestId('code')).toContainText('<WilayahPicker mode="search" labels={labelsEn}');
  await page.getByRole('combobox', { name: 'Search region' }).fill('johan pahwalan');
  await expect(page.getByRole('listbox').getByRole('option').first()).toHaveText('Johan Pahlawan, Aceh Barat, Aceh (formerly Johan Pahwalan)');
});

test('core demos: search by postal code, migrate an old kode', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Kata kunci pencarian').fill('80361');
  await expect(page.getByTestId('cari')).toContainText('Tuban, Kuta, Badung, Bali');
  await page.getByRole('group', { name: 'Contoh kode lama' }).getByRole('button', { name: '72.06.07.2021' }).click();
  await expect(page.getByTestId('migrasi')).toContainText('Dihapus');
  await page.getByRole('textbox', { name: 'Kode lama' }).fill('72.01.09.2012');
  await expect(page.getByTestId('migrasi')).toContainText('72.01.24.2007');
});

test('alamat demo parses on demand; map drills into a provinsi', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Urai', exact: true }).click();
  await expect(page.getByTestId('urai')).toContainText('34.04.07.2002');

  await page.locator('#peta [data-kode="51"]').click({ force: true });
  await expect(page.getByRole('navigation', { name: 'Posisi peta' })).toContainText('Bali');
  await page.locator('#peta [data-kode="51.03"]').click({ force: true });
  await expect(page.locator('.map-out')).toContainText('Kabupaten Badung, 6 kecamatan');
});

test('repeat visits load from IndexedDB without the network', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-nw-picker]').getByLabel('Provinsi').locator('option[value="51"]')).toBeAttached();
  await page.waitForTimeout(300); // let the IndexedDB write finish
  let dataRequests = 0;
  await page.route('**/provinsi.json', (route) => { dataRequests++; return route.abort(); });
  await page.reload();
  await expect(page.locator('[data-nw-picker]').getByLabel('Provinsi').locator('option[value="51"]')).toBeAttached();
  expect(dataRequests).toBe(0);
});

test('no accessibility violations (axe, WCAG 2.1 AA)', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-nw-picker]').getByLabel('Provinsi').locator('option[value="51"]')).toBeAttached();
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});
