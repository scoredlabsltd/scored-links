const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const api=require('../public-code.js');
const location=(search='',hash='')=>({search,hash});
test('public code is carried as public purpose, never token',()=>{const x=api.links('ABCDEFGH');assert.equal(x.canonical,'HTTPS://LINKS.SCOREDLABS.COM/ABCDEFGH');assert.equal(x.app,'scored://open?customerCode=ABCDEFGH&purpose=public-code');assert(!/[?&](t|token)=/.test(JSON.stringify(x)));});
test('strict alphabet and purpose/duplicate/shadow parameters',()=>{for(const code of ['O0I1AAAA','abcdefgH','ABCDEFG','ABCDEFGHI'])assert.throws(()=>api.links(code));for(const q of ['?customerCode=ABCDEFGH','?customerCode=ABCDEFGH&purpose=token','?customerCode=ABCDEFGH&purpose=public-code&t=bad','?customerCode=ABCDEFGH&purpose=public-code&customerCode=JKLMNPQR'])assert.equal(api.entry(location(q)).kind,'invalid');});
test('legacy explicit token routes are never replaced by stored public code',()=>{const store={getItem:()=> 'ABCDEFGH'};assert.equal(api.entry(location('?t=synthetic-long-nonissued-token'),store),null);assert.equal(api.entry(location('?device=SCORED-56789A'),store),null);});
test('cold page recovery preserves only public code without credentials',()=>{const data=new Map();const store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};const body={children:[],appendChild(x){this.children.push(x);}};const doc={body,createElement(tag){return{tag,children:[],appendChild(x){this.children.push(x);}};}};api.landing({kind:'public-code',code:'ABCDEFGH'},{sessionStorage:store},doc,'https://apps.apple.com/us/app/scored-court/id6772306424','https://play.google.com/apps/testing/com.scoredlabs.scored');assert.equal(api.entry(location(),store).code,'ABCDEFGH');assert.equal(body.children[0].children.filter(x=>x.tag==='a').length,3);assert.equal(data.size,1);assert(!JSON.stringify(body).includes('token='));});
test('storage denial still provides explicit install/open recovery links',()=>{const store={getItem(){throw Error('denied');}};assert.equal(api.entry(location(),store),null);assert.equal(api.entry(location('?customerCode=ABCDEFGH&purpose=public-code'),store).code,'ABCDEFGH');});
test('denied session storage reads and writes preserve exact app and store destinations', () => {
  const sessionStorage = {
    getItem() { throw new Error('Session storage read denied'); },
    setItem() { throw new Error('Session storage write denied'); }
  };
  const doc = {
    createElement(tag) {
      return {
        tag,
        children: [],
        appendChild(child) { this.children.push(child); }
      };
    }
  };
  doc.body = doc.createElement('body');
  const { iosInstallUrl, installUrl } = JSON.parse(fs.readFileSync('install-target.json', 'utf8'));

  assert.equal(api.entry(location(), sessionStorage), null);
  const entry = api.entry(location('?customerCode=ABCDEFGH&purpose=public-code'), sessionStorage);
  api.landing(entry, { sessionStorage }, doc, iosInstallUrl, installUrl);

  const links = doc.body.children[0].children
    .filter(child => child.tag === 'a')
    .map(({ textContent, href }) => [textContent, href]);
  assert.deepEqual(links, [
    ['Open Scored', 'scored://open?customerCode=ABCDEFGH&purpose=public-code'],
    ['Install for iPhone', 'https://apps.apple.com/us/app/scored-court/id6772306424'],
    ['Install for Android', 'https://play.google.com/apps/testing/com.scoredlabs.scored']
  ]);
});
test('actual 404 handles every eight-character path without credential resolver',()=>{const source=fs.readFileSync('404.html','utf8').split('<script>')[1].split('</script>')[0];for(const code of ['ABCDEFGH','O0I1AAAA','12345678']){let target;vm.runInNewContext(source,{window:{location:{pathname:'/'+code,search:'',hash:'',replace:v=>target=v}}});assert(target.startsWith('/open.html?customerCode='));assert(!target.includes('resolve-token'));}let target;vm.runInNewContext(source,{window:{location:{pathname:'/ABCD23',search:'',hash:'',replace:v=>target=v}}});assert(target.endsWith('/resolve-token/ABCD23'));});
test('existing deployment and association assets remain valid JSON',()=>{for(const path of ['install-target.json','.well-known/assetlinks.json','.well-known/apple-app-site-association']){JSON.parse(fs.readFileSync(path,'utf8'));}assert.equal(fs.readFileSync('CNAME','utf8').trim(),'links.scoredlabs.com');});

test('explicit retired eight-character token links cannot enter legacy launch',()=>{for(const query of ['?t=ABCDEFGH','?token=ABCD1234'])assert.equal(api.entry(location(query)).kind,'invalid');});
test('scanner checksum verification precedes extraction and complete history remains enabled',()=>{const s=fs.readFileSync('.github/workflows/public-links-validation.yml','utf8');assert(s.indexOf('sha256sum --check')<s.indexOf('tar -xzf'));assert(s.includes('551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb'));assert(s.includes('--log-opts=--all --redact=100'));assert(!s.includes('continue-on-error'));});
test('Android App Links declares the Scored app association', () => {
  const associations = JSON.parse(fs.readFileSync('.well-known/assetlinks.json', 'utf8'));
  assert.ok(associations.some(({ relation, target }) =>
    target?.package_name === 'com.scoredlabs.scored' &&
    target.namespace === 'android_app' &&
    relation?.includes('delegate_permission/common.handle_all_urls')));
});

function openPilotFeedback(hash = '') {
  const requests = [];
  const storage = new Map();
  const listeners = new Map();
  const form = {
    elements: Object.entries({
      easeOfUse: '5', scoreboardReadability: '4', improvedPlayingExperience: 'yes',
      useScoredAgain: 'yes', improvement: ''
    }).map(([name, value]) => ({ name, value })),
    reportValidity: () => true,
    addEventListener: (type, listener) => listeners.set(type, listener)
  };
  const note = { textContent: '' };
  const paragraph = { textContent: 'Your answers have been saved for this match. See you on court!' };
  const thanks = {
    hidden: true, focus() {},
    querySelector: selector => selector === 'p' ? paragraph : null
  };
  const nodes = { form, '#match-note': note, '#thanks': thanks, '#survey': {}, '#submit': {}, '#error': {} };
  let nextId = 1;
  vm.runInNewContext(fs.readFileSync('pilot-feedback/feedback.js', 'utf8'), {
    location: location('', hash),
    document: { querySelector: selector => nodes[selector] },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    crypto: { randomUUID: () => `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}` },
    FormData: class extends Map {
      constructor(form) { super(form.elements.map(({ name, value }) => [name, value])); }
    },
    AbortController, setTimeout: () => 1, clearTimeout() {},
    async fetch(url, options) {
      requests.push(options);
      return { ok: true, json: async () => ({ ok: true }) };
    }
  });
  return { note, thanks, paragraph, requests, submit: () => listeners.get('submit')({ preventDefault() {} }) };
}

test('bare pilot feedback link submits once without a match and shows general thanks', async () => {
  const page = openPilotFeedback();
  assert.equal(page.note.textContent, 'Your answers won’t be linked to a match.');
  assert.equal(page.requests.length, 0);
  await page.submit();
  assert.equal(page.requests.length, 1);
  const [request] = page.requests;
  assert.equal(request.method, 'POST');
  const body = JSON.parse(request.body);
  assert.equal(body.action, 'submit_feedback');
  assert.equal(body.matchId, '');
  assert.equal(page.thanks.hidden, false);
  assert.equal(page.paragraph.textContent, 'Your answers have been saved. See you on court!');
});

test('malformed pilot feedback fragment prevents submission', async () => {
  const page = openPilotFeedback('#invalid');
  await page.submit();
  assert.equal(page.requests.length, 0);
});

test('AASA hands only exact DEMOFDBCK variants to the browser',()=>{
  const {paths}=JSON.parse(fs.readFileSync('.well-known/apple-app-site-association','utf8')).applinks.details[0];
  assert.deepEqual(paths,['NOT /pilot-feedback/','NOT /pilot-feedback/*','NOT /DEMOFDBCK','NOT /demofdbck','*']);
  const match=path=>paths.find(p=>p.replace(/^NOT /,'')===path||p==='*'||(p.endsWith('/*')&&path.startsWith(p.replace(/^NOT /,'').slice(0,-1))));
  for(const path of ['/DEMOFDBCK','/demofdbck','/pilot-feedback/','/pilot-feedback/sub'])assert.match(match(path),/^NOT /);
  for(const path of ['/DEMOFDBCKextra','/DEMOFDBCK/nested','/demoFDBCK','/ABCDEFGH','/open','/f/'])assert.equal(match(path),'*');
});
