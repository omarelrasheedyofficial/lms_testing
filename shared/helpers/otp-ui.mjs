import { expect } from '@playwright/test';

const STORAGE_KEY_RE = /^sb-.*-auth-token$/;
let lastLogin = 0;

export async function uiLogin(page, base, email, password) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const wait = 4000 - (Date.now() - lastLogin);
    if (wait > 0) await page.waitForTimeout(wait);
    lastLogin = Date.now();
    await page.goto(`${base}/login`);
    const tokenResp = page.waitForResponse((r) => r.url().includes('/auth/v1/token'));
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
    await page.locator('button[type=submit]').click();
    const status = (await tokenResp).status();
    if (status !== 429) return status;
    await page.waitForTimeout(65000);
  }
  return 429;
}

export const sessionsIn = (page) => page.evaluate((re) => Object.entries(localStorage).filter(([k]) => new RegExp(re).test(k)).map(([, v]) => ({ accessToken: JSON.parse(v).access_token })), STORAGE_KEY_RE.source);

export const otpScreen = (page) => page.getByRole('heading', { name: 'Verify your identity' });

export async function expectOtpScreen(page) { await expect(otpScreen(page)).toBeVisible({ timeout: 30000 }); }

export async function sendCodeInUi(page, sink, email) {
  const before = sink.count(email);
  await page.getByRole('button', { name: /send verification code/i }).click();
  await expect.poll(() => sink.count(email), { timeout: 20000 }).toBe(before + 1);
  return sink.peekCode(email);
}

export async function typeCode(page, code) {
  await page.getByLabel('Digit 1').fill(code);
}
export async function clearCode(page) {
  await page.getByLabel('Digit 6').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('Backspace');
}
export const clickVerify = (page) => page.getByRole('button', { name: /verify and continue/i }).click();
