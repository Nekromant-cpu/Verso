import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {installGuideFor,getInstallGuides}=new Function(readFileSync('src/install.js','utf8')+
  '\nreturn {installGuideFor,getInstallGuides}')();
const installGuides=getInstallGuides(id=>id);

for(const [expected,userAgent,platform='',maxTouchPoints=0] of [
  ['ios','Mozilla/5.0 (iPhone) CriOS/120 Safari/605'],
  ['ios','Mozilla/5.0 (Macintosh) Version/18 Safari/605','MacIntel',5],
  ['android','Linux Android 13 Chrome/144 Mobile'],
  ['androidFirefox','Android 14 Mobile Firefox/144'],
  ['androidOther','Linux Android 14; wv) Chrome/141'],
  ['androidOther','Linux Android SamsungBrowser/22 Chrome/144'],
  ['edge','Windows NT 10.0 Chrome/144 Edg/144'],
  ['windowsChrome','Windows NT 10.0 Chrome/144'],
  ['windowsFirefox','Windows NT 10.0 Firefox/144'],
  ['linuxFirefox','X11 Linux x86_64 Firefox/144'],
  ['linux','X11 Linux x86_64 Chrome/144'],
  ['linuxEdge','X11 Linux x86_64 Chrome/144 Edg/144'],
  ['mac','Macintosh Version/18 Safari/605','MacIntel'],
  ['desktop','Unknown']
]){
  test(userAgent,()=>{
    const id=installGuideFor({userAgent,platform,maxTouchPoints});
    assert.equal(id,expected);
    assert.ok(installGuides[id].length>=4);
  });
}
