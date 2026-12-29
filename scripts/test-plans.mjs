// P05/P06 · Run against a disposable local API in offline mode. No playback runs are started.
// To exercise C11 fully, enable Isaac diagnostics but leave the libuipc runner unconfigured.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const web = new URL(process.env.WEB_URL || 'http://127.0.0.1:5173');
const local = url => url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
assert(local(web), 'Only local test servers are supported');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  page.setDefaultTimeout(15000);
  await page.routeWebSocket('**/*', () => {});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  const select = label => page.getByRole('combobox', { name: label, exact: true });
  let api;
  // Deny every write until /health and /targets confirm the isolated test setup.
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!local(url)) return route.abort();
    if (['GET', 'OPTIONS'].includes(request.method())) return route.continue();
    const allowed = api && url.origin === api.origin && request.method() === 'POST';
    if (allowed) {
      const path = url.pathname;
      if (path === '/api/v1/environments' || /^\/api\/v1\/environments\/[\w-]+\/probe$/.test(path)) return route.continue();
      const body = request.postDataJSON();
      if (path === '/api/v1/plans' && ['mock_robot_a', 'mock_robot_b', 'isaac_e4_xt'].includes(body.target_id)) return route.continue();
      if (path === '/api/v1/runs' && body.kind === 'capture' && ['mock_robot_b', 'r1_loopback'].includes(body.target_id)) return route.continue();
    }
    errors.push('Unexpected write: ' + url.pathname);
    return route.abort();
  });
  const response = (path, method = 'GET') => page.waitForResponse(r =>
    new URL(r.url()).pathname === path && r.request().method() === method
  ).then(async r => {
    const data = await r.json();
    assert(r.ok(), JSON.stringify(data));
    return data;
  });
  const healthResponse = page.waitForResponse(r => new URL(r.url()).pathname === '/health');
  const catalog = response('/api/v1/targets');
  await page.goto(web.href);
  const health = await healthResponse;
  const status = await health.json();
  assert(health.ok() && status.mode === 'offline' && status.worker_running && status.version === '0.4.0');
  const {items} = await catalog;
  const target = id => items.find(t => t.target_id === id);
  for (const id of ['mock_robot_a', 'mock_robot_b']) assert(target(id).synthetic && target(id).type === 'mock');
  assert(target('r1_loopback').synthetic && target('r1_loopback').connection?.access === 'loopback');
  assert.equal(target('isaac_e4_xt').type, 'simulation');
  assert(items.every(t => !t.active_run_id), 'Use an idle, disposable test backend');
  api = new URL(health.url());
  const get = async path => {
    const r = await page.request.get(api.origin + '/api/v1' + path, {maxRedirects: 0});
    assert(r.ok(), 'GET ' + path + ' failed');
    return r.json();
  };
  const componentList = (await get('/components')).items;
  const available = id => componentList.some(c => c.component_id === id && c.available);
  const openTargets = () => button(/^设备与环境/).first().click();
  const openWorkbench = () => button('回放工作台').first().click();
  async function plan() {
    const snapshot = page.waitForResponse(r => /^\/api\/v1\/plans\/plan_[\w-]+$/.test(new URL(r.url()).pathname));
    await button(/^(生成并校验计划|重新生成计划|重新校验计划)$/).click();
    const data = await (await snapshot).json();
    await page.getByText(data.plan_id, {exact: true}).waitFor();
    assert.equal(await button('启动一次运行').isEnabled(), data.status === 'ready');
    return data;
  }
  async function capture(id, expectedChannels) {
    await openTargets();
    await page.locator('[data-target-id="' + id + '"]').getByRole('button', {name: '只读录制'}).click();
    assert.equal(await page.getByRole('checkbox', {checked: true}).count(), expectedChannels);
    const started = response('/api/v1/runs', 'POST');
    await button('开始只读录制').click();
    const run = await started;
    assert(run.kind === 'capture' && run.synthetic && run.target_id === id);
    await page.waitForURL(url => url.searchParams.get('run') === run.run_id);
    for (let n = 0; n < 100; n++) {
      const saved = await get('/runs/' + run.run_id);
      if (saved.status === 'completed') {
        assert.equal(saved.archive_status, 'complete');
        assert.equal(saved.submitted_count, 0);
        assert(saved.outputs.length > 0);
        return saved;
      }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error('Capture timed out: ' + run.run_id);
  }

  await openTargets();
  await button(/^组件与环境/).click();
  const probe = response('/api/v1/environments/xt_cloth_v1/probe', 'POST');
  await page.locator('[data-component-id="libuipc"]').getByRole('button', {name: '复查'}).click();
  await probe;
  await page.getByText('已更新组件和环境状态', {exact:true}).waitFor();
  await page.locator('[data-environment-id="isaac_pose_v1"]').click();
  await page.getByRole('checkbox', {name:/fixture_metric/}).check();
  const saved = response('/api/v1/environments', 'POST');
  await button('确认保存').click();
  const env = await saved;
  await page.getByText(env.environment_revision_id, {exact: true}).waitFor();
  const metric = env.steps.find(s => s.implementation === 'fixture_metric');
  assert(metric && !metric.required && metric.bindings.motion === 'robot.robot_observed');
  assert.equal(env.parent_revision_id, 'isaac_pose_v1');

  await openWorkbench();
  const both = await plan();
  assert(both.synthetic && both.target_id === 'mock_robot_a' && both.status === 'ready' && both.planned_count === 16);
  await page.reload();
  await openWorkbench();
  await select('标准轨迹').selectOption(both.episode_id);
  await select('目标设备').selectOption('mock_robot_b');
  const mismatch = await plan();
  assert(mismatch.status === 'unsupported' && mismatch.reasons.some(r => r.code === 'missing_parts' && r.parts.includes('right_gripper')));
  await select('标准轨迹').selectOption('');
  assert(await button('启动一次运行').isDisabled());
  const single = await plan();
  assert(single.status === 'ready' && single.planned_count === 1 && single.granularity === 'trajectory');
  const recorded = await capture('mock_robot_b', 1);
  console.log('C04 · 双臂、单臂兼容性校验和只读录制通过', recorded.run_id);

  const loop = await capture('r1_loopback', 5);
  await page.goto(web.href);
  await openWorkbench();
  await select('标准轨迹').selectOption(loop.outputs[0].episode_id);
  await select('目标设备').selectOption('isaac_e4_xt');
  await button('姿态复现').click();
  const pose = await plan();
  assert.equal(pose.environment_revision_id, 'isaac_pose_v1');
  assert.equal(pose.parent_run_id, loop.run_id);
  await select('仿真环境配置').selectOption(env.environment_revision_id);
  const optional = await plan();
  assert.equal(optional.status, pose.status);
  assert(optional.environment.steps.some(s => s.implementation === 'fixture_metric' && !s.required));
  assert(optional.environment.components.some(c => c.component_id === 'fixture_metric' && c.outputs.includes('metric')));
  console.log('C13 · 可选组件已写入环境修订和计划快照', env.environment_revision_id);
  await select('仿真环境配置').selectOption('xt_cloth_v1');
  assert(await button('启动一次运行').isDisabled());
  const contact = await plan();
  if (available('isaac')) assert.equal(pose.status, 'ready');
  if (!available('libuipc')) {
    assert.equal(contact.status, 'unsupported');
    assert(contact.missing_dependencies.some(d => d.implementation === 'libuipc'));
    assert.match(await page.locator('aside').last().innerText(), /libuipc/);
  }
  console.log(available('isaac') && !available('libuipc') ? 'C11 · 缺少接触求解器时姿态复现计划仍可用' :
    'C11 · 仅验证当前依赖状态。完整用例需要 Isaac 可用且 libuipc 不可用。',
    { pose: pose.status, contact: contact.status, missing: contact.missing_dependencies, capture: loop.run_id });

  // Only create test revisions in the disposable, empty skill library. Never start a replay.
  assert(local(api) && status.mode === 'offline' && loop.synthetic && both.synthetic);
  assert.equal((await get('/skills')).items.length, 0, 'Use the isolated check-integration.py runner');
  const fixture = async (path, data = {}) => {
    const result = await page.request.post(api.origin + '/api/v1' + path, { data, maxRedirects: 0 });
    assert(result.ok(), path + ' ' + await result.text());
    return result.json();
  };
  const skill = await fixture('/skills', {name: 'P06 合成参数回归'});
  async function publish(parameters) {
    const draft = await fixture('/skills/' + skill.skill_id + '/revisions', {
      episode_id: loop.outputs[0].episode_id, environment_revision_id: 'xt_cloth_v1', parameters,
    });
    return fixture('/revisions/' + draft.revision_id + '/publish');
  }
  const first = await publish({end_s: 67.06, palm_source: 'observed', cloth_offset_m: 0.001,
    right_close: 0, drive_episode_id: both.episode_id});
  const second = await publish({end_s: 23, right_close: 31});
  const revisionKey = rev => skill.skill_id + '::' + rev.revision_id;
  const endTime = page.getByLabel('接触结束时间（秒）');
  async function checkInputs(end, offset, palm, drive) {
    assert.equal(await endTime.inputValue(), String(end));
    assert.equal(await page.getByLabel('布料初态偏移（米）').inputValue(), String(offset));
    assert.equal(await page.getByLabel('掌轨来源').inputValue(), palm);
    assert.equal(await page.getByLabel('XT 驱动策略').inputValue(), drive);
  }
  async function checkPlan(rev, params) {
    const posted = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/v1/plans'));
    const saved = await plan();
    const request = (await posted).postDataJSON();
    assert.equal(request.revision_id, rev.revision_id);
    assert.deepEqual(request.params, params);
    assert.deepEqual(saved.params, params);
  }
  await page.goto(web.href);
  await select('选用修订 ' + skill.name).selectOption(first.revision_id);
  await button('回放').click();
  await checkInputs(67.06, 0.001, 'observed', both.episode_id);
  await checkPlan(first, {end_s: 67.06, cloth_offset_m: 0.001, palm_source: 'observed', drive_episode_id: both.episode_id});
  await endTime.fill('24');
  await page.getByLabel('XT 驱动策略').selectOption('');
  assert(await button('启动一次运行').isDisabled());
  await checkPlan(first, {end_s: 24, cloth_offset_m: 0.001, palm_source: 'observed', drive_episode_id: null});
  await select('技能与修订').selectOption(revisionKey(second));
  await checkInputs(23, 0, 'reference', '');
  await checkPlan(second, {end_s: 23, cloth_offset_m: 0, palm_source: 'reference', drive_episode_id: null});
  await select('技能与修订').selectOption('::');
  await checkInputs(22.1, 0, 'reference', '');
  await page.goto(web.href);
  await select('选用修订 ' + skill.name).selectOption(first.revision_id);
  await button('详情').click();
  await button('送入回放工作台').click();
  await checkInputs(67.06, 0.001, 'observed', both.episode_id);
  await select('目标设备').selectOption('r1_loopback');
  const close = page.getByLabel(/合成右爪闭合目标/);
  assert.equal(await close.inputValue(), '0');
  await close.fill('7');
  await select('技能与修订').selectOption(revisionKey(second));
  assert.equal(await close.inputValue(), '31');
  assert.deepEqual((await get('/revisions/' + first.revision_id)).parameters, first.parameters);
  console.log('P01/P02 → P06 · 修订默认值、本轮覆盖、切换修订和计划参数验证通过');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
