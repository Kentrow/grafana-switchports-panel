import { test, expect } from '@grafana/plugin-e2e';

// axe (WCAG 2.0 and 2.1, levels A and AA) on the panels only: the rest of the page belongs to Grafana.
test.use({ viewport: { width: 1280, height: 1300 } });

for (const theme of ['dark', 'light']) {
  for (const [fileName, panels] of [
    ['views.json', 2],
    ['data.json', 4],
  ] as const) {
    test(`has no accessibility violations in ${fileName}, ${theme} theme`, async ({
      gotoDashboardPage,
      readProvisionedDashboard,
      scanForA11yViolations,
      page,
    }) => {
      const { uid } = await readProvisionedDashboard({ fileName });
      await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ theme }) });
      await expect(page.getByTestId('switch-ports')).toHaveCount(panels);
      const report = await scanForA11yViolations({ include: '[data-testid="switch-ports"]' });
      expect(report).toHaveNoA11yViolations();
    });
  }
}
