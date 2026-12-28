import { expect, type Page } from '@playwright/test';
import type { Wash } from '../../../domain/laundry/washes.ts';
import { getUpcomingOutfits } from '../../../domain/planning/timeline.ts';
import type { State } from '../../../domain/types.ts';
import { findDeadlines, sortIntoLoads } from '../../../web/src/features/laundry/loads.ts';
import { button } from './controls.ts';
import { WORDS } from './words.ts';

const PLAN_DAYS = 10;

export const loadsIn = (state: State): Wash[] =>
  sortIntoLoads(state, findDeadlines(state, getUpcomingOutfits(state, PLAN_DAYS))).map(
    load => load.w,
  );

export const loadWith = (state: State, id: string) =>
  loadsIn(state).find(load => load.items.some(item => item.id === id))!;

export const loadList = (page: Page) => page.getByRole('list', { name: WORDS.laundry.loads });

export async function openLoad(page: Page, name: string) {
  const row = button(loadList(page), new RegExp(`^${name}`)).first();
  await expect(row).toBeVisible();
  const isPressed = (await row.getAttribute('aria-pressed')) === 'true';
  if (!isPressed && (await row.getAttribute('aria-expanded')) !== 'true') {
    await row.click();
  }
}

export const goBackToLaundry = (page: Page) => page.getByTitle('Laundry', { exact: true }).click();
