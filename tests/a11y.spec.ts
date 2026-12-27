import { test, expect } from '@grafana/plugin-e2e';

// axe (WCAG 2.0 and 2.1, levels A and AA) on the panels only: the rest of the page belongs to Grafana.
test.use({ viewport: { width: 1280, height: 1400 } });

for (const theme of ['dark', 'light']) {
  for (const [fileName, panels] of [
    ['views.json', 2],
    ['data.json', 4],
    ['navigation.json', 3],
  ] as const) {
    test(`has no accessibility violations in ${fileName}, ${theme} theme`, async ({
      gotoDashboardPage,
      readProvisionedDashboard,
      scanForA11yViolations,
      page,
    }) => {
      const { uid } = await readProvisionedDashboard({ fileName });
      // Only navigation.json has the variable of the highlight.
      await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ theme, 'var-port': 'Te1/1/1' }) });
      await expect(page.getByTestId('switch-ports')).toHaveCount(panels);
      // With the card of the port that has the focus.
      await page.locator('[data-port][tabindex="0"]').first().focus();
      await expect(page.getByTestId('port-card')).toBeVisible();
      const report = await scanForA11yViolations({ include: '[data-testid="switch-ports"]' });
      expect(report).toHaveNoA11yViolations();
    });
  }
}
