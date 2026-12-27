import { test, expect } from '@grafana/plugin-e2e';

// The demo stack (docker-compose.demo.yaml): a rack, the front panel of the switch that is chosen, and its alerts. It
// needs the Rack elevation panel, so Grafana 13.2 or later: `npm run e2e:demo` runs it apart from the others.
test.use({ viewport: { width: 1440, height: 1000 } });

test('goes from the rack to the switch, then from an alert to its port', async ({ gotoDashboardPage, page }) => {
  // Prometheus tells the alerts half a minute after its start.
  test.slow();
  const dashboard = await gotoDashboardPage({ uid: 'switch-ports-demo' });
  const rack = dashboard.getPanelByTitle('Rack').locator;
  const ports = dashboard.getPanelByTitle('Front panel').locator;
  const alerts = dashboard.getPanelByTitle('Alerts').locator;
  await expect(ports.locator('[data-port]')).toHaveCount(52);

  // The stack has three members of 48 ports and 4 cages.
  await rack.getByTestId('device-sw-stack-01').click();
  await expect(page).toHaveURL(/var-device=sw-stack-01/);
  await expect(ports.locator('[data-port]')).toHaveCount(156);
  await expect(ports.getByTestId('clear-highlight')).toBeHidden();

  // The port 10 of the second member is always in fault, in the fake exporter.
  await alerts
    .getByRole('row', { name: /PoeFault.*Gi2\/0\/10/ })
    .getByRole('link')
    .first()
    .click({ timeout: 60_000 });
  await expect(page).toHaveURL(/var-port=Gi2%2F0%2F10/);
  await expect(ports.getByTestId('clear-highlight')).toBeVisible();
  await expect(ports.locator('[data-port="Gi2/0/10"]')).toHaveAttribute('data-emphasis', 'highlight');

  // Another switch of the rack starts afresh: its ports are not faded.
  await rack.getByTestId('device-sw-access-01').click();
  await expect(ports.locator('[data-port]')).toHaveCount(52);
  await expect(ports.getByTestId('clear-highlight')).toBeHidden();
});
