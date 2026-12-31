import type { Page } from '@playwright/test';

export interface Problems {
  list: string[];
  allow: (...patterns: RegExp[]) => void;
}

const OF_THIS_COMPUTER = /ERR_NETWORK_CHANGED/;
const LEFT_TOO_SOON = /Cache API operation failed: Context is stopped/;
const SIZE_REPORTED_LATER = /^ResizeObserver loop completed with undelivered notifications/;

export function recordProblems(page: Page, list: string[]) {
  page.on('console', message => {
    const isHarmless = [OF_THIS_COMPUTER, LEFT_TOO_SOON].some(known => known.test(message.text()));
    if (message.type() === 'error' && !isHarmless) {
      list.push(`console: ${message.text()} ${message.location().url ?? ''}`);
    }
  });

  page.on('pageerror', error => {
    if (!SIZE_REPORTED_LATER.test(error.message)) {
      list.push(`crash: ${error.message}`);
    }
  });

  page.on('response', response => {
    if (response.status() >= 400) {
      const { pathname } = new URL(response.url());
      list.push(`${response.status()} ${response.request().method()} ${pathname}`);
    }
  });

  page.on('requestfailed', request => {
    const reason = request.failure()?.errorText ?? '';
    const wasGivenUp = /abort|cancel/i.test(reason) || OF_THIS_COMPUTER.test(reason);
    if (!wasGivenUp && !request.url().includes('/api/events')) {
      list.push(`failed: ${request.method()} ${request.url()} ${reason}`);
    }
  });
}
