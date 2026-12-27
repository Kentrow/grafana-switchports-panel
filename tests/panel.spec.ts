import { test, expect } from '@grafana/plugin-e2e';

// The provisioned dashboard.json feeds the panel the fixtures of the placement through TestData (CSV content).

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

// The provisioned data.json has the states and the labelled series, all on one screen: Grafana only draws what is seen.
test.describe('data', () => {
  test.use({ viewport: { width: 1280, height: 1300 } });

  test('tells the state of each port from a table', async ({ gotoDashboardPage, readProvisionedDashboard }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'data.json' });
    const dashboardPage = await gotoDashboardPage(dashboard);
    const panel = dashboardPage.getPanelByTitle('States').locator;
    const states = { 1: 'up', 2: 'down', 3: 'disabled', 4: 'fault', 5: 'expected', 6: 'unknown' };
    for (const [port, state] of Object.entries(states)) {
      await expect(panel.getByTestId(`port-Gi1/0/${port}`)).toHaveAttribute('data-state', state);
    }
  });

  test('draws the series of a switch and of node_exporter without a transformation', async ({
    gotoDashboardPage,
    readProvisionedDashboard,
  }) => {
    const dashboard = await readProvisionedDashboard({ fileName: 'data.json' });
    const dashboardPage = await gotoDashboardPage(dashboard);
    const lab = dashboardPage.getPanelByTitle('Prometheus series').locator;
    await expect(lab.getByTestId('port-ethernet-1/1')).toHaveAttribute('data-state', 'up');
    await expect(lab.locator('[data-lanes="49"] [data-port]')).toHaveCount(4);
    const linux = dashboardPage.getPanelByTitle('node_exporter').locator;
    await expect(linux.getByText('leaf01:9100')).toBeVisible();
    await expect(linux.getByTestId('port-swp31')).toHaveAttribute('data-state', 'disabled');
  });
});

test('goes from a switch to a stack with the variable, on the queries of the recipe', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'live.json' });
  const draw = async (device: string, bands: number) => {
    const queryParams = new URLSearchParams({ 'var-device': device });
    const dashboardPage = await gotoDashboardPage({ uid: dashboard.uid, queryParams });
    const panel = dashboardPage.getPanelByTitle(device).locator;
    await expect(panel.getByTestId('band')).toHaveCount(bands, { timeout: 5000 });
    await expect(panel.locator('[data-port]')).toHaveCount(bands * 52);
    return panel;
  };
  // Prometheus may not have scraped the exporter yet.
  await expect(() => draw('sw-access-01', 1)).toPass({ timeout: 60_000 });
  const stack = await draw('sw-stack-01', 3);
  // Gi1/0/1 is always up in dev/exporter, Gi1/0/5 always free, Gi1/0/20 always shut.
  await expect(stack.getByTestId('port-Gi1/0/1')).toHaveAttribute('data-state', 'up');
  await expect(stack.getByTestId('port-Gi1/0/5')).toHaveAttribute('data-state', 'down');
  await expect(stack.getByTestId('port-Gi1/0/20')).toHaveAttribute('data-state', 'disabled');
});
