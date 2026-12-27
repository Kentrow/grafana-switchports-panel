import { test, expect } from '@grafana/plugin-e2e';

// The provisioned dashboard.json feeds the panel tests/fixtures through TestData (CSV content).

test('draws the ports of quick-start.csv', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  const panel = dashboardPage.getPanelByTitle('Quick start').locator;
  await expect(panel.getByText('sw-hq-01')).toBeVisible();
  await expect(panel.locator('[data-port]')).toHaveCount(5);
  await expect(panel.getByTestId('port-Gi1/0/4')).toBeVisible();
});

test('draws the odd ports of a stack above the even ones, and its cages on the right', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  const panel = dashboardPage.getPanelByTitle('Stack').locator;
  await panel.scrollIntoViewIfNeeded();
  await expect(panel.getByTestId('band')).toHaveCount(3);
  const place = async (name: string) => (await panel.getByTestId(`port-${name}`).locator('rect').boundingBox())!;
  const [first, second, third, last, uplink] = await Promise.all(
    ['Gi2/0/1', 'Gi2/0/2', 'Gi2/0/3', 'Gi2/0/48', 'Te2/1/1'].map(place)
  );
  expect(second.x).toBe(first.x);
  expect(second.y).toBeGreaterThan(first.y);
  expect(third.y).toBe(first.y);
  expect(third.x).toBeGreaterThan(first.x);
  expect(uplink.x).toBeGreaterThan(last.x);
});

test('displays "No data" when the query returns nothing', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  await expect(dashboardPage.getPanelByTitle('No data').locator).toContainText('No data');
});
