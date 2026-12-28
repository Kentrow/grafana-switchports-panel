import { test, expect } from '@grafana/plugin-e2e';

// No memory leak over 100 consecutive refreshes: the JavaScript heap, measured after a garbage collection, grows no
// more between the 20th and the 100th refresh than a fraction of what the panel draws.
test('keeps its memory over 100 refreshes of 1248 ports', async ({
  gotoDashboardPage,
  readProvisionedDashboard,
  page,
}) => {
  test.setTimeout(180_000);
  const dashboard = await readProvisionedDashboard({ fileName: 'perf.json' });
  const dashboardPage = await gotoDashboardPage(dashboard);
  const ports = dashboardPage.getPanelByTitle('1248 ports').locator.locator('[data-port]');
  await expect(ports).toHaveCount(1248);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  const refresh = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await dashboardPage.refreshDashboard();
      await expect(ports).toHaveCount(1248);
    }
  };
  await refresh(20);
  const after20 = await heap();
  await refresh(40);
  const after60 = await heap();
  await refresh(40);
  const after100 = await heap();
  console.log(
    `heap after 20, 60 and 100 refreshes: ${[after20, after60, after100].map((b) => (b / 1e6).toFixed(1)).join(', ')} MB`
  );
  // Measured: 44.0, 44.1 and 44.4 MB on Grafana 12.4. A leak of the panel would keep 1248 ports per refresh.
  expect(after100 - after20).toBeLessThan(5e6);
});
