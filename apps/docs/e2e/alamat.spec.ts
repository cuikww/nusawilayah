import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('parse pasted addresses, correct one in the picker, download CSV with the correction', async ({ page }) => {
  await page.goto('/alamat.html');
  await page.getByRole('button', { name: 'Urai' }).click();
  const rows = page.getByTestId('hasil').locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Maguwoharjo');
  await expect(page.getByTestId('baku')).toHaveText('Jalan Sudirman No. 5, Denpasar Barat, Kota Denpasar, Bali 80119');

  // "bandung" is ambiguous: low confidence, alternatives listed, corrected to Kota Bandung in the picker
  await expect(rows.nth(3).locator('.tinjau')).toBeVisible();
  await page.getByRole('button', { name: 'Periksa baris 4' }).click();
  await expect(page.getByText('Kemungkinan lain:')).toBeVisible();
  const picker = page.locator('[data-nw-picker]');
  await picker.getByLabel('Provinsi').selectOption('32');
  await picker.getByLabel('Kabupaten/Kota').selectOption('32.73');
  await expect(rows.nth(3)).toContainText('dikoreksi');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh hasil (CSV)' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv).toContain('"34.04.07.2002","Maguwoharjo","Depok","Kabupaten Sleman"');
  expect(csv).toContain('"bandung","32.73","","","Kota Bandung","Jawa Barat"');
});

test('upload a CSV: the first column is parsed', async ({ page }) => {
  await page.goto('/alamat.html');
  await expect(page.getByRole('button', { name: 'Urai' })).toBeEnabled();
  await page.getByLabel('Unggah CSV').setInputFiles({
    name: 'pesanan.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('"Kel. Sarijadi, Kec. Sukasari, Kota Bandung",123\nCaturtunggal Depok Sleman,456\n'),
  });
  const rows = page.getByTestId('hasil').locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Sarijadi');
  await expect(rows.nth(1)).toContainText('Caturtunggal');
});

test('alamat page: no accessibility violations (axe, WCAG 2.1 AA)', async ({ page }) => {
  await page.goto('/alamat.html');
  await page.getByRole('button', { name: 'Urai' }).click();
  await expect(page.locator('[data-nw-picker]').getByLabel('Provinsi').locator('option[value="51"]')).toBeAttached();
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});
