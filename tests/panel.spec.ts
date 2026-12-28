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

test('keeps the numbers of 48 ports readable in a panel of 600 px', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  await page.setViewportSize({ width: 632, height: 1400 });
  const { uid } = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  // Without the sidebar that Grafana 13 puts beside a dashboard.
  const dashboardPage = await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ kiosk: '1' }) });
  const panel = dashboardPage.getPanelByTitle('Stack').locator;
  await panel.scrollIntoViewIfNeeded();
  const first = panel.getByTestId('port-Gi1/0/1');
  await expect(first).toHaveText('1');
  // 600 px, or a little less with the wider margins of the next Grafana.
  const { width } = (await panel.boundingBox())!;
  expect(width).toBeGreaterThan(580);
  expect(width).toBeLessThanOrEqual(601);
  expect((await first.locator('rect').boundingBox())!.width).toBeGreaterThanOrEqual(14);
  // The whole band fits: nothing to scroll to.
  const band = panel.getByTestId('band').first();
  expect(await band.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect(panel.getByTestId('port-Te1/1/4')).toBeInViewport();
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

// The provisioned views.json has a view per value of its variable, and the alerts of a switch.
test('colours the ports by the view that the variable chooses', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'views.json' });
  const colours = async (view: string) => {
    const dashboardPage = await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ 'var-view': view }) });
    const panel = dashboardPage.getPanelByTitle('Views').locator;
    await expect(panel.getByTestId('legend')).toContainText(view);
    const fill = (name: string) =>
      panel
        .getByTestId(`port-${name}`)
        .locator('rect')
        .first()
        .evaluate((rect) => getComputedStyle(rect).fill);
    return Promise.all(['Gi1/0/1', 'Gi1/0/6', 'Te1/1/1'].map(fill));
  };
  // Loads of 2, 83 and 61 %: three ranges of the thresholds.
  const load = await colours('load');
  expect(new Set(load).size).toBe(3);
  const vlan = await colours('vlan');
  expect(new Set(vlan).size).toBe(3);
  expect(vlan).not.toEqual(load);
});

test('shows the card of a port, and follows its link', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'views.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  const port = dashboardPage.getPanelByTitle('Views').locator.getByTestId('port-Te1/1/2');
  await port.hover();
  await expect(page.getByTestId('port-card')).toContainText('Uplink sw-core-02');
  await expect(page.getByTestId('port-card')).toContainText(/load58(\.0)?%/);
  await port.click();
  await expect(page).toHaveURL(/switch-ports-data.*var-device=sw-hq-01&var-port=Te1(%2F|\/)1(%2F|\/)2/);
});

test('marks the alerts, and gives the choice between the links of a port made of series', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'views.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  const panel = dashboardPage.getPanelByTitle('Alerts').locator;
  await expect(panel.locator('[data-alerts-of="Gi1/0/7"]')).toHaveText('2');
  await expect(panel.getByTestId('device-alerts-sw-hq-03')).toContainText('HighTemperature');
  await panel.getByTestId('port-Gi1/0/7').click();
  // An item of the menu is a link in Grafana 12, a menu item in Grafana 13.
  const details = page.getByRole('menu').locator('a', { hasText: 'Port details' });
  await expect(details).toHaveAttribute('href', /var-device=sw-hq-03&var-port=Gi1(%2F|\/)0(%2F|\/)7/);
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

test('shows the PoE of a switch, on the queries of the recipe', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'live.json' });
  await expect(async () => {
    const queryParams = new URLSearchParams({ 'var-device': 'sw-stack-01', 'var-view': 'power' });
    const dashboardPage = await gotoDashboardPage({ uid: dashboard.uid, queryParams });
    const panel = dashboardPage.getPanelByTitle('sw-stack-01').locator;
    // In dev/exporter, port 1 of each member feeds a device with 3.05 W, port 10 is in fault and port 2 has no device.
    await expect(panel.getByTestId('port-Gi3/0/1').locator('[data-poe="delivering"]')).toBeVisible({ timeout: 5000 });
    await expect(panel.getByTestId('port-Gi3/0/10').locator('[data-poe="fault"]')).toBeVisible();
    await expect(panel.getByTestId('port-Gi3/0/2').locator('[data-poe]')).toHaveCount(0);
    await panel.getByTestId('port-Gi3/0/1').hover();
    await expect(page.getByTestId('port-card')).toContainText('3.05 W');
  }).toPass({ timeout: 60_000 });
});
