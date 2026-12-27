import { test, expect } from '@grafana/plugin-e2e';

// The provisioned dashboard.json feeds the panel tests/fixtures through TestData (CSV content).

test('reads the rows of quick-start.csv', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  await expect(dashboardPage.getPanelByTitle('Quick start').locator.getByTestId('switch-ports')).toHaveText(
    '5 rows received'
  );
});

test('displays "No data" when the query returns nothing', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  await expect(dashboardPage.getPanelByTitle('No data').locator).toContainText('No data');
});
