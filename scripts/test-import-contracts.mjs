// Run from the frontend against a disposable API-mode Vite server and an empty offline backend.
// Set WEB_URL and NUMPY_PYTHON (a Python interpreter with NumPy). No private fixtures are read.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const web = new URL(process.env.WEB_URL);
const local = u => u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
assert.ok(local(web));

// Both files use the same shuffled 3 × 22 matrix. Only the surrounding fields distinguish their purpose.
const fixtures = JSON.parse(execFileSync(process.env.NUMPY_PYTHON || 'python3', ['-IB', '-c', `
import numpy as np, json, base64, io
def pack(**fields):
    buf = io.BytesIO()
    np.savez_compressed(buf, **fields)
    return base64.b64encode(buf.getvalue()).decode()
body = [f"torso_joint{i}" for i in range(1,5)] + [f"{s}_arm_joint{i}" for s in ("left","right") for i in range(1,8)]
fingers = [f"{s}_gripper_finger_joint{i}" for s in ("left","right") for i in (1,2)]
perm = np.random.default_rng(42).permutation(22)
q = np.arange(66).reshape(3,22)[:,perm] / 100
fields = dict(q=q, names=np.array(body+fingers)[perm])
ts = [0, .005, .012345679]
record = pack(**fields, times=ts, q_command=q+1, epoch_ns=np.array([0,5000000,12345679])+1800000000000000001)
plan = pack(**fields, t=ts, q_nominal=q, goal=np.repeat(np.eye(4)[None],3,axis=0), gap=[1,2,3], close=0., lift=.005, open=.012)
generic = pack(t=[100,120,121], names=["axis_a","axis_b"], q=[[1,2],[3,4],[5,6]])
hold = pack(t=[0,.005,.010,.015], body_rad=np.zeros((4,18)), body_names=body,
    finger_m=np.zeros((4,4)), source_t=[np.nan,1.,1.,np.nan], clock=[1.,2.,2.,1.],
    phase=["entry","hold","hold","release"], mode_force=[False,True,True,False],
    sim_mask=[False,True,True,True], right_target_valid=[False,False,False,True],
    right_target_gap_mm=[np.nan,np.nan,9.,10.], purpose="preview", hardware_ready=False)
print(json.dumps(dict(body=body, fingers=fingers, record=record, plan=plan, hold=hold, generic=generic)))
`], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(12000);
  await page.routeWebSocket('**/*', () => {});
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  let api;
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (!local(url)) return route.abort();
    if (!['GET', 'OPTIONS'].includes(req.method()) &&
        (url.origin !== api || !/^\/api\/v1\/(assets|imports|exports|skills|revisions)(\/|$)/.test(url.pathname))) {
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(web.href);
  const base = await page.evaluate(async () => {
    const client = await import('/src/api/client.ts');
    if (!client.apiMode) throw Error('Vite must run with --mode api');
    const account = await client.session(); // verifies backend version, offline mode and worker
    if (account.role !== 'operator' || (await client.get('/imports')).items.length ||
        (await client.get('/skills')).items.length) throw Error('Use a fresh disposable database');
    return client.base;
  });
  assert.ok(local(new URL(base)));
  api = new URL(base).origin;
  const result = await page.evaluate(async ({ body, fingers, record, plan, hold }) => {
    const { get, job, post } = await import('/src/api/client.ts');
    const { fromEpisode } = await import('/src/api/libraryAdapters.ts');
    async function ingest(name, data) {
      const form = new FormData();
      form.append('file', new Blob([data]), name);
      const { asset_id } = await post('/assets', form);
      const { import_id } = await job('/imports', { asset_id });
      const inspected = await get('/imports/' + import_id);
      const { episode_id } = await job('/imports/' + import_id + '/normalize', {});
      const episode = fromEpisode(await get('/episodes/' + episode_id));
      const { tracks } = await get('/episodes/' + episode_id + '/samples');
      return { importer: inspected.importer_id, episode, tracks: Object.fromEntries(tracks.map(t => [t.track_id, t])) };
    }
    const matrix = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const recorded = await ingest('synthetic_record.npz', matrix(record));
    const planned = await ingest('synthetic_plan.npz', matrix(plan));
    const paused = await ingest('synthetic_hold.npz', matrix(hold));
    const rows = [0, 20.25].map((t_ms, n) => ({
      n, i: 4*n, t_ms, reference_ms: 20*n, target: Array(18).fill(0), measured: Array(18).fill(1),
      gripper_target: [0, 20], gripper_measured: [1, 21],
    }));
    rows.push({ ...rows[1], t_ms: 31.5, settle_sample: 0 });
    const trace = await ingest('synthetic_trace.json', JSON.stringify({
      format: 'r1-xt-trace-v1', hz: 50, joint_names: body, rows,
    }));
    const nullable = await ingest('synthetic_nullable.r1traj', JSON.stringify({
      format: 'r1traj', version: '0.1', purpose: 'preview', coverage: 'segment',
      robot: { joint_names: body, finger_names: fingers, frame: 'base_link' },
      source: { kind: 'synthetic' }, skill: { revision: 1, variant: 'test' }, scene: {},
      phases: [{ id: 'hold', t_us: 0 }],
      frames: [0, 5000, 14000].map((t_us, i) => ({
        t_us, source_clock_us: [50, 50, 10][i],
        reference: { q_rad: Array(18).fill(1), left: { mode: 'unknown' }, right: { mode: 'position', target_gap_mm: 40 } },
        observed: { finger_m: [null, null, 0.02, -0.02] },
      })),
    }));
    return { recorded, planned, trace, nullable, paused };
  }, fixtures);
  const { recorded, planned, trace, nullable, paused } = result;
  assert.equal(recorded.importer, 'paper_real_npz');
  assert.equal(planned.importer, 'phase6_npz');
  assert.ok(!Object.values(planned.tracks).some(t => t.role === 'command'));
  for (const [data, role] of [[recorded, 'observed'], [planned, 'reference']]) {
    const track = data.tracks[role + '.body'];
    assert.equal(track.role, role);
    assert.equal(data.episode.tracks.find(t => t.id === track.track_id).role, role);
    assert.deepEqual(track.names, fixtures.body);
    assert.deepEqual(track.values[1], fixtures.body.map((_, i) => (22 + i) / 100));
    assert.deepEqual(track.t_ns, ['0', '5000000', '12345679']);
  }
  console.log('C01 PASS · shuffled equal-shape NPZ, observed and reference roles');
  assert.deepEqual(paused.tracks['reference.body'].clocks.source_ns.slice(1, 3), ['1000000000', '1000000000']);
  assert.deepEqual(paused.tracks['reference.body'].t_ns, ['0', '5000000', '10000000', '15000000']);
  assert.deepEqual(paused.tracks['event.phase'].t_ns, ['0', '5000000', '15000000']);
  assert.equal(recorded.tracks['observed.body'].clocks.epoch_ns[0], '1800000000000000001');
  assert.deepEqual(trace.tracks['observed.body'].t_ns, ['0', '20250000', '31500000']);
  assert.deepEqual(trace.tracks['command.body'].t_ns, ['0', '20250000']);
  assert.equal(trace.tracks['event.settle'].count, 1);
  assert.equal(trace.tracks['event.submission'].count, 2);
  assert.deepEqual(nullable.tracks['reference.body'].clocks.source_ns, ['50000', '50000', '10000']);
  assert.deepEqual(nullable.tracks['reference.body'].t_ns, ['0', '5000000', '14000000']);
  console.log('C02 PASS · irregular samples, repeated source clocks, terminal observation excluded from submissions');

  assert.equal(nullable.episode.semantics.rightTcp, null);
  assert.deepEqual(nullable.tracks['observed.fingers'].values[0], [null, null, 0.02, -0.02]);
  await page.reload();
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  await click('导入轨迹');
  await page.getByLabel('上传主文件').setInputFiles({
    name: 'synthetic_generic.npz', mimeType: 'application/octet-stream', buffer: Buffer.from(fixtures.generic, 'base64'),
  });
  await page.getByText('synthetic_generic.npz', { exact: true }).waitFor();
  await click('进入检查与映射');
  assert.ok(await page.getByRole('button', { name: '确认归一化' }).isDisabled());
  await page.getByLabel('确认导入器').selectOption('generic_npz');
  await page.getByLabel(/字段映射选项/).fill(JSON.stringify({
    time_field: 't', time_unit: 'us', value_field: 'q', names_field: 'names',
    units: ['rad', 'm'], source_domain: 'synthetic', role: 'observed', track_id: 'observed.joints',
  }));
  await click('确认归一化');
  await page.getByText(/axis_a · 1 rad/).first().waitFor();
  assert.equal(await page.getByLabel('预览轨道').inputValue(), 'observed.joints');
  console.log('P03 → P04 PASS · generic NPZ requires explicit selection, units and role');
  await page.goto(web.href);
  await click('导入轨迹');
  await page.getByRole('button', { name: /^标准轨迹/ }).first().click();
  await page.getByRole('row').filter({ hasText: nullable.episode.id }).getByRole('button', {name: '检查预览'}).click();
  await page.getByLabel('预览轨道').selectOption('observed.fingers');
  await page.getByText(/left_gripper_finger_joint1 · —/).first().waitFor();
  await page.getByText(/right_gripper_finger_joint1 · 0.02/).first().waitFor();
  const name = 'C09-合成轨迹';
  const draft = await page.evaluate(async ({ name, episode_id }) => {
    const { post } = await import('/src/api/client.ts');
    const skill = await post('/skills', { name });
    return post('/skills/' + skill.skill_id + '/revisions', {
      episode_id,
      phases: [
        { name: '初始标记', start_ns: '7', end_ns: null, origin: { kind: 'fixture' } },
        { name: '测试区间', start_ns: '8', end_ns: '101', channel: 'observed' },
      ],
      semantics: {
        intent: 'pick',
        transforms: [{ parent: 'base', child: 'tool', source: 'manual', translation_m: [0.01, 0.02, 0.03] }],
        anchors: [{ frame: 'cloth', source: 'manual', mesh_version: 1, face: 12, weights: [0.25,0.5,0.25] }],
      },
    });
  }, { name, episode_id: planned.episode.id });
  await page.goto(web.href);
  await click(name);
  const details = page.locator('details').filter({ hasText: '坐标变换与抓点标定' });
  await details.locator('summary').click();
  const calibration = await details.locator('pre').innerText();
  assert.match(calibration, /translation_m/);
  assert.match(calibration, /weights/);
  const field = label => page.getByText(label, {exact: true}).locator('..').locator('input');
  await page.locator('input[value="初始标记"]').fill('改名标记');
  await field('操作对象').fill('布料');
  await field('参考坐标系').fill('base');
  await field('右工具中心点 (TCP)').fill('tool');
  await field('抓取锚点').fill('cloth:12');
  await field('数据来源').fill('synthetic');
  const response = page.waitForResponse(r => r.url().endsWith('/publish') && r.request().method() === 'POST');
  await click('发布并锁定');
  const published = await (await response).json();
  assert.equal(published.status, 'published');
  assert.deepEqual(published.phases, [{ ...draft.phases[0], name: '改名标记' }, draft.phases[1]]);
  assert.deepEqual(published.semantics.transforms, draft.semantics.transforms);
  assert.deepEqual(published.semantics.anchors, draft.semantics.anchors);
  assert.equal(published.semantics.graspAnchor, 'cloth:12');
  const restored = await page.evaluate(async revision_id => {
    const { post, job, base } = await import('/src/api/client.ts');
    const { asset_id } = await job('/exports', {revision_id});
    const res = await fetch(base + '/assets/' + asset_id + '/content');
    if (!res.ok) throw Error('Export download failed');
    const form = new FormData();
    form.append('file', await res.blob(), 'semantic-roundtrip.zip');
    const uploaded = await post('/assets', form);
    const { import_id } = await job('/imports', {asset_id: uploaded.asset_id});
    const { episode_id } = await job('/imports/' + import_id + '/normalize', {});
    return (await post('/skills/from-episode', {episode_id})).revisions[0];
  }, published.revision_id);
  assert.deepEqual(restored.semantics, published.semantics);
  assert.deepEqual(errors, []);
  console.log('C09 PASS · null display, tool and anchor metadata, browser edit, revision export and restore');
} finally {
  await browser.close();
}
