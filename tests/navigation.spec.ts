import { test, expect } from '@grafana/plugin-e2e';

// The provisioned navigation.json has a switch with a link per port, a stack with two, and the layouts table. All of it
// on one screen: Grafana only draws what is seen.
test.use({ viewport: { width: 1280, height: 1400 } });

test('goes through the ports with the keyboard, from the card to the link', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  const panel = dashboardPage.getPanelByTitle('Switch').locator;
  const card = page.getByTestId('port-card');
  const focused = page.locator('[data-port]:focus');
  await expect(panel.locator('[data-port][tabindex="0"]')).toHaveCount(1);

  // Tab goes from the name of the switch, which has its own link, to the first port, then out of the panel.
  await panel.getByRole('link', { name: 'sw-hq-01' }).focus();
  await page.keyboard.press('Tab');
  await expect(focused).toHaveAttribute('data-port', 'Gi1/0/1');
  await expect(card).toContainText('Desk 1');

  const way = [
    ...[
      ['ArrowDown', 'Gi1/0/2'],
      ['ArrowRight', 'Gi1/0/4'],
      ['ArrowUp', 'Gi1/0/3'],
      ['End', 'Te1/1/3'],
      ['ArrowLeft', 'Te1/1/1'],
      ['ArrowLeft', 'Gi1/0/23'],
      ['Home', 'Gi1/0/1'],
      ['End', 'Te1/1/3'],
      ['ArrowLeft', 'Te1/1/1'],
    ],
  ];
  for (const [key, port] of way) {
    await page.keyboard.press(key);
    await expect(focused).toHaveAttribute('data-port', port);
    await expect(card).toContainText(port);
  }
  // The card is whole, although it is higher than the panel.
  const [bottom, end] = [await card.boundingBox(), await card.getByText('lldp_neighbour').boundingBox()];
  expect(end!.y + end!.height).toBeLessThanOrEqual(bottom!.y + bottom!.height);
  await expect(card.getByText('lldp_neighbour')).toBeInViewport({ ratio: 1 });
  // The other uplink of the aggregate.
  await expect(panel.locator('[data-peer]')).toHaveAttribute('data-port', 'Te1/1/2');
  const outline = await focused
    .locator('rect')
    .first()
    .evaluate((rect) => getComputedStyle(rect).strokeWidth);
  expect(outline).toBe('3px');

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/switch-ports-data.*var-port=Te1(%2F|\/)1(%2F|\/)1/);
});

test('leaves the panel after one stop, and comes back to the last port', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  const panel = dashboardPage.getPanelByTitle('Switch').locator;
  await panel.getByTestId('port-Gi1/0/1').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await expect(panel.locator('[data-port]:focus')).toHaveCount(0);
  await expect(page.getByTestId('port-card')).toBeHidden();
  await page.keyboard.press('Shift+Tab');
  await expect(panel.locator('[data-port]:focus')).toHaveAttribute('data-port', 'Gi1/0/3');
});

test('opens the menu of the links from the keyboard, and gives the focus back to the port', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  const panel = dashboardPage.getPanelByTitle('Stack').locator;
  await panel.getByTestId('port-Gi1/0/2').focus();
  // From a member of the stack to the next one.
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-port]:focus')).toHaveAttribute('data-port', 'Gi2/0/1');
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu.locator('a')).toHaveText(['Port details', 'Switch']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.locator('[data-port]:focus')).toHaveAttribute('data-port', 'Gi2/0/1');
  await page.keyboard.press('Enter');
  // Grafana gives the focus to the first link once the menu is drawn.
  await expect(menu.locator('a').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/switch-ports-data.*var-port=Gi2(%2F|\/)0(%2F|\/)1/);
});

test('highlights the ports of the variable, until its button clears it', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const queryParams = new URLSearchParams({ 'var-port': 'sw-stack-01:Gi2/0/*' });
  const dashboardPage = await gotoDashboardPage({ uid, queryParams });
  const stack = dashboardPage.getPanelByTitle('Stack').locator;
  await expect(stack.locator('[data-emphasis="highlight"]')).toHaveCount(48);
  await expect(stack.getByTestId('port-Gi1/0/1')).toHaveAttribute('data-emphasis', 'dim');
  // A panel that has none of these ports stays as it is.
  await expect(dashboardPage.getPanelByTitle('Switch').locator.locator('[data-emphasis]')).toHaveCount(0);
  await stack.getByRole('button', { name: '48 ports' }).click();
  await expect(stack.locator('[data-emphasis]')).toHaveCount(0);
  await expect(page).not.toHaveURL(/Gi2/);
});

test('follows the link of a switch, from its column or from the links of the ports', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const dashboardPage = await gotoDashboardPage({ uid });
  // Port details leads to another place from each port: it is not a link of the switch.
  await expect(
    dashboardPage.getPanelByTitle('Stack').locator.getByRole('link', { name: 'sw-stack-01' })
  ).toHaveAttribute('href', /var-device=sw-stack-01$/);
  await dashboardPage.getPanelByTitle('Switch').locator.getByRole('link', { name: 'sw-hq-01' }).click();
  await expect(page).toHaveURL(/switch-ports-data.*var-device=sw-hq-01/);
});

test('draws the switches that the variable chooses, from the layouts table', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
}) => {
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const draw = async (...devices: string[]) => {
    const queryParams = new URLSearchParams(devices.map((device) => ['var-device', device]));
    const panel = (await gotoDashboardPage({ uid, queryParams })).getPanelByTitle('Layouts').locator;
    await expect(panel.getByRole('heading', { name: devices.at(-1) })).toBeVisible();
    return panel;
  };
  const panel = await draw('sw-desk-01', 'arista-7050cx3');
  await expect(panel.locator('section')).toHaveCount(2);
  await expect(panel.locator('[data-lanes="0"] [data-port]')).toHaveCount(2);
  const box = async (port: string) => (await panel.getByTestId(`port-${port}`).locator('rect').first().boundingBox())!;
  const [first, second, fifth] = await Promise.all(['port1', 'port2', 'port5'].map(box));
  expect(second.y).toBe(first.y);
  expect([fifth.x, fifth.y > first.y]).toEqual([first.x, true]);
});

/** What the test reads of a frame in the answer of a data source. */
interface Frame {
  schema: { fields: Array<{ name: string }> };
  data: { values: unknown[][] };
}

test('keeps the focus and the card on their port when a refresh changes the rows', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  let isGone = (_port: string) => false;
  // The answers of the data source, without the rows of some ports.
  await page.route('**/api/ds/query*', async (route) => {
    const response = await route.fetch();
    const body: { results: Record<string, { frames?: Frame[] }> } = await response.json();
    for (const { data, schema } of Object.values(body.results).flatMap(({ frames = [] }) => frames)) {
      const names = data.values[schema.fields.findIndex(({ name }) => name === 'port')];
      if (names) {
        data.values = data.values.map((values) => values.filter((_, i) => !isGone(String(names[i]))));
      }
    }
    await route.fulfill({ response, json: body });
  });
  const { uid } = await readProvisionedDashboard({ fileName: 'navigation.json' });
  const dashboardPage = await gotoDashboardPage({ uid, queryParams: new URLSearchParams({ refresh: '5s' }) });
  const card = page.getByTestId('port-card');
  const focused = page.locator('[data-port]:focus');

  const panel = dashboardPage.getPanelByTitle('Switch').locator;
  await panel.getByTestId('port-Gi1/0/3').focus();
  await expect(card).toContainText('Gi1/0/3');
  isGone = (port) => port === 'Gi1/0/1';
  await expect(panel.getByTestId('port-Gi1/0/1')).toBeHidden({ timeout: 15_000 });
  await expect(focused).toHaveAttribute('data-port', 'Gi1/0/3');
  await expect(card).toContainText('Gi1/0/3');

  // The first member of the stack is gone: the second one is drawn in its place.
  const stack = dashboardPage.getPanelByTitle('Stack').locator;
  await stack.getByTestId('port-Gi2/0/7').focus();
  await expect(card).toContainText('Gi2/0/7');
  isGone = (port) => /^\D+1\//.test(port);
  await expect(stack.getByTestId('port-Gi1/0/7')).toBeHidden({ timeout: 15_000 });
  await expect(focused).toHaveAttribute('data-port', 'Gi2/0/7');
  await expect(card).toContainText('Gi2/0/7');
});
