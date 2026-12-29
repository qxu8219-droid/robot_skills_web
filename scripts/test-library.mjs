// Run against a disposable, empty or previously tested offline database using the synthetic demo.r1traj.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';

const web = new URL(process.env.WEB_URL || 'http://127.0.0.1:5173');
const fixture = process.env.DEMO_TRAJECTORY;
const local = url => url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
assert.ok(local(web), 'WEB_URL 仅允许本机回环地址');
assert.ok(fixture, '请设置 DEMO_TRAJECTORY 指向后端 contracts/examples/demo.r1traj');

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
});
try {
  const page = await browser.newPage({acceptDownloads: true, viewport: {width: 1440, height: 1000}});
  page.setDefaultTimeout(15000);
  // Keep Vite hot updates from interrupting a multi-page transaction.
  await page.routeWebSocket("**/*", () => {});
  const errors = [];
  let origin, mockPlan;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!local(url)) return route.abort();
    if (url.origin === origin && request.method() === 'POST' && url.pathname === '/api/v1/runs' &&
        mockPlan && request.postDataJSON().kind === 'replay' && request.postDataJSON().plan_id === mockPlan) {
      return route.continue();
    }
    if (!['GET','OPTIONS'].includes(request.method()) &&
        (url.origin !== origin || !/^\/api\/v1\/(assets|imports|exports|mappings|skills|revisions|plans)(\/|$)/.test(url.pathname))) {
      return route.abort();
    }
    return route.continue();
  });
  const health = page.waitForResponse(r => new URL(r.url()).pathname === '/health' && r.status() === 200);
  await page.goto(web.href);
  const healthResponse = await health;
  const state = await healthResponse.json();
  assert.equal(state.mode, 'offline');
  assert.equal(state.worker_running, true);
  assert.equal(state.version, '0.4.0');
  origin = new URL(healthResponse.url()).origin;
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const click = name => button(name).click();
  async function action(method, path, trigger) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === method && path.test(new URL(r.url()).pathname)),
      trigger(),
    ]);
    const result = await response.json();
    assert.ok(response.ok(), method + ' ' + path + ' ' + JSON.stringify(result));
    return result;
  }

  await click('导入轨迹');
  const ticket = await action('POST', /\/imports$/, () => page.getByLabel('上传主文件').setInputFiles(fixture));
  await page.getByText(ticket.import_id, {exact: true}).waitFor();
  await click('进入检查与映射');
  await page.getByRole('heading', {name: '字段映射核对'}).waitFor();
  const templateName = '合成映射-' + randomUUID().slice(0, 8);
  await page.getByPlaceholder('新模板名称').fill(templateName);
  const template = await action('POST', /\/mappings$/, () => click('保存模板'));
  await page.getByLabel('映射模板').selectOption(template.mapping_id);
  await action('POST', /\/normalize$/, () => click('确认归一化'));
  await page.getByLabel('采样点', {exact:true}).waitFor();
  await page.getByLabel('预览轨道').selectOption('observed.fingers');
  await page.getByText(/left_gripper_finger_joint1 ·/).first().waitFor();
  const packet = page.waitForEvent('download');
  await click('导出标准轨迹包');
  const download = await packet;
  assert.equal(await download.failure(), null);
  const episode = download.suggestedFilename().replace(/\.zip$/, '');
  assert.match(episode, /^ep_/);
  const read = async path => {
    const response = await page.request.get(origin + '/api/v1' + path);
    assert.ok(response.ok(), path);
    return response.json();
  };
  const converted = await read('/episodes/' + episode);
  assert.equal(converted.import_id, ticket.import_id);
  assert.equal(converted.lineage.mapping_id, template.mapping_id);
  assert.equal(converted.metadata.source_domain, 'synthetic');
  assert.ok(converted.tracks.some(track => track.role === 'observed'));
  assert.ok(converted.tracks.some(track => track.role === 'reference'));

  await page.getByRole('button', { name: /^技能库/ }).first().click();
  await click('新建技能');
  const name = '合成验收-' + randomUUID().slice(0,8);
  await page.getByPlaceholder('例如：折角包布二次抓取').fill(name);
  await page.locator('form select').selectOption(episode);
  const draft = await action('POST', /\/skills\/[^/]+\/revisions$/, () => click('创建草稿'));
  assert.equal(draft.episode_id, episode);
  await page.getByRole('heading', {name, exact:true}).waitFor();
  await page.locator('textarea').fill('首版 · 已核对轨道');
  // Sidebar navigation doesn't fire beforeunload. Cancelling must preserve the current draft.
  const leaving = page.waitForEvent('dialog', { timeout: 3000 }).then(async dialog => {
    assert.equal(dialog.type(), 'confirm');
    await dialog.dismiss();
  });
  await Promise.all([leaving, button('回放工作台').click()]);
  assert.equal(await page.locator('textarea').inputValue(), '首版 · 已核对轨道');
  const published = await action('POST', /\/publish$/, () => click('发布并锁定'));
  assert.equal(published.status, 'published');
  assert.equal(published.notes, '首版 · 已核对轨道');
  // C03: a later draft must not change an earlier run's revision or parameters.
  const original = await page.evaluate(async revision_id => {
    const api = await import('/src/api/client.ts');
    const ticket = await api.job('/plans', { revision_id, target_id: 'mock_robot_a',
      mode: 'hardware_replay', params: { hold_s: 0.25 } });
    return api.get('/plans/' + ticket.plan_id);
  }, published.revision_id);
  assert(original.synthetic && original.target_id === 'mock_robot_a' && original.status === 'ready');
  mockPlan = original.plan_id;
  const run = await page.evaluate(async plan_id => {
    const api = await import('/src/api/client.ts');
    return api.post('/runs', { kind: 'replay', plan_id }, crypto.randomUUID());
  }, mockPlan);
  // The worker advances independently of the browser.
  for (let retry = 0; retry < 50; retry++) {
    const snapshot = await read('/runs/' + run.run_id);
    if (snapshot.status === 'completed') break;
    assert(['queued', 'running', 'finishing'].includes(snapshot.status));
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert.equal((await read('/runs/' + run.run_id)).status, 'completed');
  const derived = await action('POST', /\/skills\/[^/]+\/revisions$/, () => click('派生新修订'));
  assert.equal(derived.parent_revision_id, published.revision_id);
  await page.locator('textarea').fill('派生 · 保留来源');
  await action('PATCH', /\/revisions\/[^/]+$/, () => click('保存草稿'));
  await page.getByText('草稿已保存', {exact:true}).waitFor();
  const refreshed = await read('/skills/' + published.skill_id);
  assert.equal(refreshed.revisions[0].notes, '派生 · 保留来源');
  assert.equal(refreshed.revisions[1].notes, '首版 · 已核对轨道');
  await click('返回技能库');
  await page.getByPlaceholder('搜索技能名称或标签…').fill(name);
  await page.getByLabel('选用修订 ' + name).selectOption(published.revision_id);
  await click('回放');
  assert.equal(await page.getByLabel('技能与修订').inputValue(), published.skill_id + '::' + published.revision_id);
  assert.equal(await page.getByLabel('标准轨迹').inputValue(), episode);
  assert.equal(await page.getByLabel('目标设备').inputValue(), 'mock_robot_a');
  await action('POST', /\/plans$/, () => click('生成并校验计划'));
  await page.getByText('计划校验通过', {exact:true}).waitFor();
  const old = await read('/runs/' + run.run_id);
  assert.equal(old.revision_id, published.revision_id);
  assert.equal(old.status, 'completed');
  const oldPlan = await read('/plans/' + old.plan_id);
  assert.equal(oldPlan.params.hold_s, 0.25);
  assert.equal(oldPlan.digest, original.digest);
  assert.deepEqual(oldPlan.revision_snapshot, original.revision_snapshot);
  assert.deepEqual(errors, []);
  console.log('P03 → P04 → P01 → P02 → P06 通过', {
    episode, skill: published.skill_id, published: published.revision_id, draft: derived.revision_id,
  });
} finally {
  await browser.close();
}
