// Takes the screenshots of the catalog (src/img/screenshot-*.png) from the dev stack: `npm run build`, then
// `npm run server` running for ten minutes or more, so that the live dashboard has loads and alerts. Each one is a panel
// alone, in kiosk mode, 1060 px wide at a device scale of 1.5. Run with `npm run screenshots`.
import { chromium } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GRAFANA = process.env.GRAFANA_URL ?? 'http://localhost:3000';
const IMG = process.env.SCREENSHOTS_DIR ?? join(ROOT, 'src', 'img');
/** Below the panel, the footer of the kiosk mode. */
const FOOTER = 44;

const browser = await chromium.launch();

/** Opens a panel in a window of this height, hovers a port if there is one, and saves what is seen. */
async function shoot(name, height, path, port) {
  const page = await browser.newPage({ viewport: { width: 1060, height: height + FOOTER }, deviceScaleFactor: 1.5 });
  await page.goto(`${GRAFANA}/d/${path}&orgId=1&kiosk`);
  await page.locator('[data-port]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  if (port) {
    await page.getByTestId(`port-${port}`).hover();
    await page.getByTestId('port-card').waitFor();
  } else {
    await page.mouse.move(5, 5);
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(IMG, `screenshot-${name}.png`), clip: { x: 0, y: 0, width: 1060, height } });
  await page.close();
}

await Promise.all([
  // A stack of three switches coloured by its load, and the card of a port in alert.
  shoot(
    'stack',
    470,
    'switch-ports-live?viewPanel=panel-1&var-device=sw-stack-01&var-view=load&theme=dark',
    'Gi2/0/10'
  ),
  // The power that each port delivers, and one member of the stack highlighted.
  shoot(
    'poe',
    470,
    'switch-ports-live?viewPanel=panel-1&var-device=sw-stack-01&var-view=power&var-port=Gi2/0/*&theme=light'
  ),
  // A colour per VLAN, and the card of an uplink.
  shoot('vlan', 420, 'switch-ports-views?viewPanel=panel-1&var-view=vlan&theme=dark', 'Te1/1/1'),
  // Ports broken out, and SONiC numbers, placed by the layouts table.
  shoot(
    'layouts',
    400,
    'switch-ports-navigation?viewPanel=panel-3&var-device=dell-s5248f&var-device=arista-7050cx3&theme=light'
  ),
]);
await browser.close();
