import { test, expect } from '@grafana/plugin-e2e';

// Screenshots of the front panels in both themes, compared with the baselines of visual.spec.ts-snapshots. They run in
// the Playwright image of Docker against the Grafana version of docker-compose.yaml, the same on a laptop and in CI:
// `npm run e2e:visual`, and `npm run e2e:visual:update` to accept a change of the drawing.

/** Panels to compare, by title: each dashboard is opened once for all of its own. */
const PAGES = [
  // High enough for every panel: Grafana only draws what is seen.
  { fileName: 'dashboard.json', height: 2200, panels: { stack: 'Stack', breakout: 'Broken out ports' } },
  { fileName: 'data.json', height: 900, panels: { states: 'States' } },
  { fileName: 'views.json', height: 900, panels: { load: 'Views', alerts: 'Alerts' }, card: 'port-Te1/1/1' },
  { fileName: 'views.json', height: 900, panels: { vlan: 'Views' }, view: 'vlan' },
];

for (const theme of ['dark', 'light']) {
  for (const { fileName, height, panels, view, card } of PAGES) {
    test(`draws ${Object.keys(panels).join(' and ')} as before, ${theme} theme`, async ({
      gotoDashboardPage,
      readProvisionedDashboard,
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height });
      const { uid } = await readProvisionedDashboard({ fileName });
      const queryParams = new URLSearchParams({ theme, ...(view && { 'var-view': view }) });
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
