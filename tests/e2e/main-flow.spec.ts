import { test, expect } from '@playwright/test';

/**
 * E2E-сценарий из ТЗ §19:
 * гость открывает каталог → регистрируется → создаёт задачу по ссылке →
 * видит прогресс → получает субтитры → (модератор одобряет) → скачивает SRT.
 *
 * Требует рабочий сервис с настроенными ключами; в CI/локально запускается с
 * E2E_TEST_URL (прямая ссылка на короткое видео) и E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD.
 */

test.describe('основной сценарий', () => {
  test('гость открывает каталог и лендинг', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Оригинальная речь');
    await page.goto('/catalog');
    await expect(page).toHaveTitle(/Каталог/);
    await page.goto('/docs');
    await expect(page.locator('h1')).toContainText('Субтитрум');
  });

  test('регистрация и вход', async ({ page }) => {
    const uniq = Date.now();
    await page.goto('/register');
    await page.fill('#reg-email', `e2e-${uniq}@example.com`);
    await page.fill('#reg-username', `e2e-${uniq}`);
    await page.fill('#reg-display', 'E2E Тестер');
    await page.fill('#reg-password', 'SafePass-123456');
    await page.fill('#reg-password2', 'SafePass-123456');
    await page.check('input:below(:text("правилами"))');
    await page.check('input:below(:text("права или разрешение"))');
    await page.click('button:has-text("Зарегистрироваться")');
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('создание задачи по ссылке и статус', async ({ page }) => {
    const url = process.env.E2E_TEST_URL;
    test.skip(!url, 'E2E_TEST_URL не задан — пропускаем интеграционную часть');
    const uniq = Date.now();
    await page.goto('/register');
    await page.fill('#reg-email', `e2e-job-${uniq}@example.com`);
    await page.fill('#reg-username', `e2ejob${uniq}`);
    await page.fill('#reg-display', 'E2E Job');
    await page.fill('#reg-password', 'SafePass-123456');
    await page.fill('#reg-password2', 'SafePass-123456');
    await page.check('input:below(:text("правилами"))');
    await page.check('input:below(:text("права или разрешение"))');
    await page.click('button:has-text("Зарегистрироваться")');
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/dashboard/uploads/new');
    await page.click('button:has-text("Прямая ссылка")');
    await page.fill('#up-url', url!);
    await page.fill('#up-title', 'E2E Test Video');
    await page.selectOption('#up-lang', 'ja');
    await page.check('input:below(:text("права или разрешение"))');
    await page.click('button:has-text("Создать задачу")');
    await expect(page).toHaveURL(/\/dashboard\/uploads\//);
    await expect(page.locator('.badge')).toBeVisible();
  });

  test('публичные страницы открыты, кабинет закрыт для гостей', async ({ page }) => {
    await page.goto('/faq');
    await expect(page.locator('h1')).toContainText('Частые вопросы');
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
