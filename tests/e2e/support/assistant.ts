import { expect, type Page } from '@playwright/test';
import { button, exactButton, mainView } from './controls.ts';
import { WORDS } from './words.ts';

const LAPTOP = 1024;
export const isBesidePage = (page: Page) => (page.viewportSize()?.width ?? 0) >= LAPTOP;

export const sidebar = (page: Page) =>
  page.locator(`section[aria-label="${WORDS.assistant.name}"]`);

export const assistantButton = (page: Page) =>
  exactButton(page.locator('#bar, nav'), WORDS.assistant.name);

export const messageBox = (page: Page) =>
  sidebar(page).getByRole('textbox', { name: WORDS.assistant.message });

export const ownMessages = (page: Page) => sidebar(page).locator('[data-mine]');

export const ownMessage = (page: Page, text: string) =>
  ownMessages(page).filter({ hasText: text }).last();

export async function openAssistant(page: Page) {
  await expect(mainView(page)).toBeVisible();
  const comesBackByItself = await page.evaluate(() => Boolean(history.state?.assistant));
  if (!comesBackByItself && !(await sidebar(page).isVisible())) {
    await assistantButton(page).click();
  }

  await expect(sidebar(page)).toBeVisible();
}

async function write(page: Page, text: string) {
  await expect(async () => {
    await messageBox(page).fill(text);
    await expect(messageBox(page)).toHaveValue(text, { timeout: 500 });
  }).toPass({ timeout: 8000 });
}

export async function say(page: Page, text: string) {
  await openAssistant(page);
  await write(page, text);
  await button(sidebar(page), WORDS.assistant.send).click();
  await expect(ownMessage(page, text)).toBeVisible();
  await expect(button(sidebar(page), WORDS.assistant.stop)).toHaveCount(0);
}

export async function leaveAssistant(page: Page) {
  if (await sidebar(page).isVisible()) {
    const wayOut = new RegExp(`^(${WORDS.assistant.back}|${WORDS.close})$`);
    await button(sidebar(page), wayOut).filter({ visible: true }).click();
  }

  await expect(sidebar(page)).toBeHidden();
}
