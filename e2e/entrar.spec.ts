import { expect, test } from '@playwright/test';

test.describe('Entrar (/entrar)', () => {
  test('mostra a tela de entrada com e-mail, senha e botão', async ({ page }) => {
    await page.goto('/entrar');
    await expect(page).toHaveTitle(/Entrar/);
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await expect(page.locator('input[name="senha"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Esqueci minha senha' })).toBeVisible();
  });

  test('e-mail ou senha inválidos mostram erro sem vazar detalhes', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('input[name="email"]').fill('ninguem@exemplo.test');
    await page.locator('input[name="senha"]').fill('senha-errada-de-teste');
    await page.getByRole('button', { name: 'Entrar' }).click();
    // A mensagem é genérica de propósito (não revela se o e-mail existe).
    await expect(page.locator('[aria-live]', { hasText: 'E-mail ou senha incorretos.' })).toBeVisible({ timeout: 20_000 });
  });

  test('área logada redireciona quem não entrou', async ({ page }) => {
    await page.goto('/financeiro');
    await expect(page).toHaveURL(/\/entrar/);
  });
});
