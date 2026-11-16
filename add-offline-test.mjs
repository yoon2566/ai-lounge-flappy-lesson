import fs from 'node:fs';
const p='tests/save-fix.test.mjs',source=fs.readFileSync(p,'utf8'),at="  if(process.env.FULL_FIX_CHECK==='1'){";
const content=`
    await s.evaluate(()=>go(24));const sourceBefore=await s.evaluate(()=>state.gameHTML);
    const pendingDownload=s.waitForEvent('download');await s.getByRole('button',{name:'HTML 다운로드',exact:true}).click();const downloaded=await pendingDownload,offlinePath=path.join(out,'offline-full-game.html');await downloaded.saveAs(offlinePath);
    const offlineHTML=fs.readFileSync(offlinePath,'utf8');assert.ok(offlineHTML.includes('data:image/webp;base64,'));assert.equal(await s.evaluate(()=>state.gameHTML),sourceBefore);
    const imageURLs=await s.evaluate(()=>Object.values(readGameAssets(state.gameHTML)).map(asset=>asset.url));for(const url of imageURLs)assert.ok(!offlineHTML.includes(url));
    const oc=await browser.newContext({offline:true}),op=await oc.newPage(),offlineNetwork=[];op.on('request',request=>{if(request.url().startsWith('http'))offlineNetwork.push(request.url())});await op.goto('file:///'+offlinePath.replaceAll('\\\\','/'));
    await op.waitForFunction(()=>window.FlappyLessonImages?.images?.background?.complete);assert.ok(await op.evaluate(()=>window.FlappyLessonImages.images.background.naturalWidth>0));assert.equal(await op.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(10,10,1,1).data[3]),255);assert.deepEqual(offlineNetwork,[]);await op.screenshot({path:path.join(out,'offline-full-game.png')});await oc.close();
    const offlineChecks=await s.evaluate(async()=>{const url=Object.values(readGameAssets(state.gameHTML))[0].url;const fixture='<html><head><style>body{background-image:url('+url+')}</style></head><body><img src="'+url+'"><script>const picture="'+url.replaceAll('/','\\\\/')+'";<'+ '/script></body></html>';const result=await prepareOfflineGameHTML(fixture);let denied=false;try{await prepareOfflineGameHTML(safeGameHTML('<html></html>',{assets:{background:{url:'https://outside.example/image.webp'}}}))}catch{denied=true}return {remaining:result.includes(url)||result.includes(url.replaceAll('/','\\\\/')),embedded:result.includes('data:image/webp;base64,'),denied}});assert.deepEqual(offlineChecks,{remaining:false,embedded:true,denied:true});
    pass('Actual downloaded HTML embeds lesson images and runs with Chrome network offline; CSS, HTML and JS references replaced, external fetch refused, source preserved');
`;
fs.writeFileSync(p,source.replace(at,at+content));
const lesson='src/lesson.js';fs.writeFileSync(lesson,fs.readFileSync(lesson,'utf8').replace('reportId=crypto.randomUUID()','reportId=lessonRandomUUID()'));
