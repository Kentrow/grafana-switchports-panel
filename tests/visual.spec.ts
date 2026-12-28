import { test, expect } from '@grafana/plugin-e2e';

// Screenshots of the front panels in both themes, compared with the baselines of visual.spec.ts-snapshots. They run in
// the Playwright image of Docker against the Grafana version of docker-compose.yaml, the same on a laptop and in CI:
// `npm run e2e:visual`, and `npm run e2e:visual:update` to accept a change of the drawing.

/** Panels to compare, by title: each dashboard is opened once for all of its own. */
const PAGES = [
  // High enough for every panel: Grafana only draws what is seen.
  { fileName: 'dashboard.json', height: 2200, panels: { stack: 'Stack', breakout: 'Broken out ports' } },
  // 48 ports in a panel of 600 px: the smallest that must stay readable.
  { fileName: 'dashboard.json', width: 616, height: 2200, panels: { narrow: 'Stack' } },
  { fileName: 'data.json', height: 900, panels: { states: 'States' } },
  { fileName: 'views.json', height: 900, panels: { load: 'Views', alerts: 'Alerts' }, card: 'port-Te1/1/1' },
  { fileName: 'views.json', height: 900, panels: { vlan: 'Views' }, variables: { 'var-view': 'vlan' } },
  {
    fileName: 'navigation.json',
    height: 1400,
    panels: { highlight: 'Stack', layouts: 'Layouts' },
    variables: { 'var-port': 'sw-stack-01:Gi2/0/1*' },
  },
];

for (const theme of ['dark', 'light']) {
  for (const { fileName, width = 1280, height, panels, variables, card } of PAGES) {
    test(`draws ${Object.keys(panels).join(' and ')} as before, ${theme} theme`, async ({
      gotoDashboardPage,
      readProvisionedDashboard,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const { uid } = await readProvisionedDashboard({ fileName });
      const queryParams = new URLSearchParams({ theme, ...variables });
      const dashboardPage = await gotoDashboardPage({ uid, queryParams });
      await page.evaluate(() => document.fonts.ready);
      for (const [name, title] of Object.entries(panels)) {
        const panel = dashboardPage.getPanelByTitle(title).locator.getByTestId('switch-ports');
        // Soft: a difference does not hide those of the next panels.
        await expect.soft(panel).toHaveScreenshot(`${theme}-${name}.png`);
      }
      if (card) {
        await dashboardPage.getPanelByTitle('Views').locator.getByTestId(card).hover();
        await expect.soft(page.getByTestId('port-card')).toHaveScreenshot(`${theme}-card.png`);
      }
    });
  }
}
