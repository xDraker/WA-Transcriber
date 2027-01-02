/** Optional, explicit online test. Sends only the committed synthetic fixture if
 * Chrome reaches its recognition service. Never include a user recording. */
import { chromium } from 'playwright';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { extname } from 'node:path';
if (!process.argv.includes('--online-synthetic')) {
  console.error('Se requiere --online-synthetic para autorizar la voz sintética externa.');
  process.exit(2);
}
const extension = resolve('.output/chrome-mv3');
const clip = Buffer.from((await readFile('tests/fixtures/speech-chrome-synthetic.ogg.base64','utf8')).trim(),'base64');
const profile = await mkdtemp(join(tmpdir(),'wa-speech-probe-'));
let context, server;
try {
  context = await chromium.launchPersistentContext(profile, {
    ...(process.env.WA_CHROME_EXECUTABLE ? {executablePath:process.env.WA_CHROME_EXECUTABLE} : {channel:'chromium'}),
    headless:true,
    args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))
    ?? await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:5_000}).catch(()=>null);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  let target;
  if(worker) target=`chrome-extension://${new URL(worker.url()).host}/speech.html`;
  else {
    // Headless-shell builds may not load extensions; test the same compiled
    // entrypoint over loopback, and explicitly label this limitation.
    server=createServer(async(req,res)=>{
      const path=new URL(req.url,'http://localhost').pathname;
      if (!/^\/[a-zA-Z0-9/_.-]+$/.test(path)||path.includes('..')) {res.writeHead(404).end();return;}
      if(path==='/favicon.ico'){res.writeHead(204).end();return;}
      try{
        const file=resolve(extension,'.'+path);
        const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css'}[extname(file)]??'application/octet-stream';
        const contents=await readFile(file);
        res.writeHead(200,{'Content-Type':mime});res.end(contents);
      }catch{res.writeHead(404).end();}
    });
    await new Promise(resolveListen=>server.listen(0,'127.0.0.1',resolveListen));
    target=`http://127.0.0.1:${server.address().port}/speech.html`;
  }
  await page.goto(target);
  const frame=page.frameLocator('iframe');
  const status=frame.locator('#speech-status');
  await status.waitFor();
  await frame.locator('#speech-status').filter({hasNotText:'Comprobando compatibilidad…'}).waitFor({timeout:10_000});
  const info=await frame.locator('body').evaluate(async()=>{
    const mic=await navigator.permissions.query({name:'microphone'}).catch(()=>null);
    return {userAgent:navigator.userAgent,recognition:typeof(window.SpeechRecognition??window.webkitSpeechRecognition),policy:document.featurePolicy?.allowsFeature('microphone'),mic:mic?.state};
  });
  const initial=await status.innerText();
  console.log(JSON.stringify({mode:worker?'extension':'loopback-entrypoint',info,initial}));
  if(!initial.startsWith('Listo')){
    console.log('RESULTADO: no disponible, no se inició reconocimiento ni se envió audio.');
    process.exitCode=1;
  } else {
    await frame.locator('#speech-file').setInputFiles({name:'synthetic.ogg',mimeType:'audio/ogg',buffer:clip});
    await frame.locator('#consent').check();
    await frame.locator('#start').click();
    await frame.locator('#cancel').waitFor({state:'visible'});
    await frame.locator('#cancel').evaluate(el=>new Promise(resolveWait=>{
      if(el.disabled) return resolveWait(true);
      const timer=setInterval(()=>{if(el.disabled){clearInterval(timer);resolveWait(true);}},100);
    }));
    const final=await status.innerText();
    const transcript=await frame.locator('#transcript').inputValue();
    console.log(JSON.stringify({final,transcript,errors}));
    if(!final.startsWith('Reconocimiento finalizado.')||!transcript.trim()){console.log('RESULTADO: el reconocimiento real NO funcionó.');process.exitCode=1;}
    else {console.log('RESULTADO: reconocimiento real de voz sintética completado.');}
  }
}finally{
  await context?.close();
  if(server)await new Promise(resolveClose=>server.close(resolveClose));
  await rm(profile,{recursive:true,force:true});
}
