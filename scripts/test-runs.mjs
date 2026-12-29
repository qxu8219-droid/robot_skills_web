// Browser regression for C06, C07, C10 and review. Run with check-integration.py.
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const web = new URL(process.env.WEB_URL || 'http://127.0.0.1:5173');
const local = u => ['localhost', '127.0.0.1'].includes(u.hostname);
assert(local(web));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const page = await browser.newPage({viewport: {width: 1440, height: 940}});
page.setDefaultTimeout(12000);
const errors = [];
const starts = [];
const button = name => page.getByRole('button', {name, exact: typeof name === 'string'}).first();
let base;
let lookups = 0, streams = 0;
page.on('pageerror', error => errors.push(error.message));
page.on('request', req => {
  if (req.url().includes('/runs/by-request/')) lookups++;
  if (req.url().includes('/stream?after=')) streams++;
});
await page.route('**/*', route => {
  const req = route.request(), url = new URL(req.url());
  if (!local(url)) return route.abort();
  if (['GET', 'OPTIONS'].includes(req.method())) return route.continue();
  if (req.method() === 'POST' && base && url.origin === new URL(base).origin) {
    if (url.pathname.endsWith('/plans') && ['mock_robot_a','mock_robot_b'].includes(req.postDataJSON().target_id)) return route.continue();
    if (url.pathname.endsWith('/runs') && req.postDataJSON().kind === 'replay') {
      starts.push(req.headers()['idempotency-key']);
      return route.continue();
    }
    if (/\/(cancel|annotations|exports)$/.test(url.pathname)) return route.continue();
  }
  errors.push('Unexpected write ' + url.pathname);
  return route.abort();
});
const read = async path => {
  const r = await page.request.get(base + path);
  assert(r.ok());
  return r.json();
};
const response = (path, method = 'POST') => page.waitForResponse(r =>
  new URL(r.url()).pathname.endsWith(path) && r.request().method() === method
).then(async r => {
  const result = await r.json();
  assert(r.ok(), JSON.stringify(result));
  return result;
});
async function launch(scenario, target = 'mock_robot_a', drop = false) {
  await button('回放工作台').click();
  await page.locator('select').filter({has:page.locator('option[value="mock_robot_a"]')}).selectOption(target);
  await page.locator('select').filter({has:page.locator('option[value="normal"]')}).selectOption(scenario);
  const planned = page.waitForResponse(r => r.url().includes('/plans/plan_'));
  await button('生成并校验计划').click();
  const plan = await (await planned).json();
  assert(plan.synthetic && plan.target_id === target && plan.status === 'ready');
  if (drop) await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      const result = await original(...args);
      if (result.url.endsWith('/runs') && args[1]?.method === 'POST') {
        window.fetch = original;
        throw new TypeError('Simulate lost response after commit');
      }
      return result;
    };
  });
  const start = response('/runs');
  await button('启动一次运行').dblclick();
  const result = await start;
  assert(result.synthetic && result.target_id === target);
  await page.getByRole('heading', {name:result.run_id}).waitFor();
  return result.run_id;
}
async function finish(id, status) {
  await page.getByText(new RegExp('^#\\d+ · ' + status + '$')).waitFor();
  const r = await read('/runs/' + id);
  assert.equal(r.status, status);
  const events = await page.getByText(/^#\d+ · [a-z_]+$/).allTextContents();
  assert.deepEqual(events.map(e=>Number(e.split(' ')[0].slice(1))),Array.from({length:r.last_seq},(_,i)=>i+1));
  return r;
}
async function download(name) {
  const saved = page.waitForEvent('download');
  await button(name).click();
  const file = await saved;
  assert(file.suggestedFilename().endsWith('.zip') && (await stat(await file.path())).size > 0);
}
try {
  await page.goto(web.href);
  base = await page.evaluate(async () => {
    const client = await import('/src/api/client.ts');
    const account = await client.session();
    if (!client.apiMode || account.active_runs.length || account.role !== 'operator') throw Error('Need an idle offline test instance');
    return client.base;
  });
  assert(local(new URL(base)));
  const observer = await browser.newPage();
  await observer.route('**/*', route => {
    const req = route.request();
    return local(new URL(req.url())) && ['GET', 'OPTIONS'].includes(req.method()) ? route.continue() : route.abort();
  });
  const first = await launch('warning','mock_robot_a',true);
  const observedRun = observer.waitForResponse(r => r.url() === base + '/runs/' + first);
  await observer.goto(web.href + '?role=observer&run=' + first);
  const view = await (await observedRun).json();
  assert.equal(view.run_id, first);
  assert.deepEqual(view.allowed_actions, []);
  assert.equal(await observer.getByRole('button', { name:'请求停止' }).count(), 0);
  await observer.close();
  await page.reload();
  await page.getByRole('heading', {name:first}).waitFor();
  assert.equal((await finish(first,'completed')).task_result,'unknown');
  assert.equal(starts.length,1);
  assert(lookups > 0);
  await page.getByText(/· warning$/).first().waitFor();
  // Interrupt a real stream, then let the page backfill from /events.
  await page.route('**/stream?after=*', route => route.abort('connectionreset'), {times: 1});
  const second = await launch('normal','mock_robot_b');
  await page.getByText(/事件流短暂断开/).waitFor();
  const accepted = await finish(second,'completed');
  assert.equal(accepted.device_result,'accepted');
  assert.equal(accepted.archive_status,'complete');
  assert.equal(accepted.task_result,'unknown');
  await button(/人工标注/).click();
  for (const phase of ['保持','']) {
    await page.getByLabel('标注范围').selectOption(phase);
    await page.getByLabel(phase ? '阶段结果' : '整体结果').selectOption('success');
    await page.locator('textarea').fill('合成回环标注测试' + phase);
    const saved = response('/annotations');
    await button('保存人工标注').click();
    assert.equal((await saved).task_result,phase ? 'unknown' : 'success');
  }
  await button('人工标注 (2)').waitFor();
  await download('导出复盘报告');
  await download('导出轨迹 ZIP');
  await button('复盘与对比').click();
  const compare = page.waitForResponse(r=>r.url().includes('/comparison?') && r.url().includes(first));
  await page.getByLabel('对比轮次').selectOption(first);
  assert((await compare).ok());
  await download('导出对比报告');
  const cancel = await launch('normal');
  const stopping = response('/cancel');
  await button('请求停止').click();
  assert.equal((await stopping).status,'cancel_requested');
  await finish(cancel,'cancelled');
  const lost = await launch('lost_result');
  const unknown = await finish(lost,'unknown');
  assert.equal(unknown.device_result,'unknown');
  assert.equal(unknown.task_result,'unknown');
  assert.equal(starts.length,4);
  assert.equal(new Set(starts).size,4);
  assert(starts.every(Boolean) && streams > 0);
  const observed = response('/session','GET');
  await page.goto(web.href + '?role=observer&run=' + second);
  assert.equal((await observed).role,'observer');
  await button(/人工标注/).click();
  assert(await button('保存人工标注').isDisabled());
  assert.deepEqual(errors,[]);
  console.log('C06/C07/C10 and review passed', {starts: starts.length, lookups, streams});
} catch (error) {
  console.error(errors,(await page.locator('body').innerText()).slice(-1300));
  throw error;
} finally { await browser.close(); }
