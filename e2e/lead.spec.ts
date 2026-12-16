import { expect, test } from '@playwright/test';

test.describe('Lead público (/lead)', () => {
  test('carrega o formulário de orçamento completo', async ({ page }) => {
    await page.goto('/lead');
    await expect(page.getByRole('heading', { name: 'Leve o show para o seu evento' })).toBeVisible();
    await expect(page.getByLabel('Seu nome ou nome da casa')).toBeVisible();
    await expect(page.getByLabel('Cidade do evento')).toBeVisible();
    await expect(page.getByLabel('UF')).toBeVisible();
    await expect(page.getByLabel('Data desejada')).toBeVisible();
    await expect(page.getByLabel('Tipo de evento')).toBeVisible();
    await expect(page.getByLabel('WhatsApp com DDD')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pedir orçamento' })).toBeVisible();
    await expect(page.getByText('Usamos estes dados só para responder o seu pedido.')).toBeVisible();
  });

  test('não é indexado por buscadores', async ({ page }) => {
    await page.goto('/lead');
    const meta = (await page.locator('meta[name="robots"]').getAttribute('content')) ?? '';
    expect(meta.toLowerCase()).toMatch(/noindex|nofollow|none/);
  });
});
