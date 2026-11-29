import { expect, test } from '@playwright/test';
import { OPENPDF_TOOL_SLUGS } from '../src/lib/openpdfCatalog';

test.describe('OpenPDF All-17-Tools Aesthetic, Navigation & Zero-Footer Audit', () => {
  test('renders clean centered Hub, breadcrumb tool switcher, Undo/Redo scoping, Light/Dark parity, zero Agents button, and zero footer across all 17 routes', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByTestId('hub-hero-heading')).toHaveText(
      'All your PDF tools, right in your browser.',
    );
    expect(await page.locator('footer').count()).toBe(0);
    await expect(page.locator('[data-agent-action="open-agent-guide"]')).toHaveCount(0);

    // Undo / Redo buttons are hidden on the Home Hub (history-free surface)
    await expect(page.getByTestId('undo-button')).toHaveCount(0);
    await expect(page.getByTestId('redo-button')).toHaveCount(0);

    await expect(page.getByTestId('hub-tools-grid').locator('a')).toHaveCount(
      OPENPDF_TOOL_SLUGS.length,
    );

    // Toggle dark theme and verify dark class + zero footer
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    expect(await page.locator('footer').count()).toBe(0);

    // Audit every single one of the 17 tool routes for HTTP 200, clean breadcrumb & zero footer
    for (const slug of OPENPDF_TOOL_SLUGS) {
      const resp = await page.goto(`./${slug}/`);
      expect(resp?.status(), `Expected 200 OK on /${slug}/`).toBe(200);
      await expect(page.getByTestId('brand-home-link')).toBeVisible();
      await expect(page.getByTestId('btn-quick-tool-switcher')).toBeVisible();
      expect(
        await page.locator('footer').count(),
        `Expected zero <footer> elements on /${slug}/`,
      ).toBe(0);

      const horizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(
        horizontalOverflow,
        `Expected zero horizontal overflow on /${slug}/`,
      ).toBeLessThanOrEqual(1);
    }

    // Return to All Tools via OpenPDF header mark
    await page.getByTestId('brand-home-link').click();
    await expect(page.getByTestId('hub-hero-heading')).toBeVisible();
    expect(await page.locator('footer').count()).toBe(0);
  });
});
