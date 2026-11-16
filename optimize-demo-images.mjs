import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage(),results=[];
try{for(const name of ['background.webp','bird-original.webp','coin-original.webp']){
 const original=fs.readFileSync('assets/'+name),input='data:image/webp;base64,'+original.toString('base64');
 const encoded=await page.evaluate(async src=>{
  const image=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src});
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const before=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  for(const quality of [.88,.93,.97]){const data=canvas.toDataURL('image/webp',quality),copy=await new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.src=data});ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(copy,0,0);const after=ctx.getImageData(0,0,canvas.width,canvas.height).data;let square=0,alphaMax=0;for(let i=0;i<before.length;i+=4){for(let n=0;n<3;n++)square+=(before[i+n]-after[i+n])**2;alphaMax=Math.max(alphaMax,Math.abs(before[i+3]-after[i+3]))}const mse=square/(before.length/4*3),psnr=mse?10*Math.log10(255**2/mse):100;if(psnr>=36&&alphaMax===0)return {data,width:canvas.width,height:canvas.height,quality,psnr,alphaMax}}
  return null;
 },input);
 if(!encoded)throw Error('Quality target failed: '+name);const bytes=Buffer.from(encoded.data.split(',')[1],'base64');if(bytes.length>original.length*.75)throw Error('Insufficient reduction: '+name);
 fs.mkdirSync('assets/optimized',{recursive:true});fs.writeFileSync('assets/optimized/'+name,bytes);const {data,...metrics}=encoded;results.push({name,...metrics,originalBytes:original.length,optimizedBytes:bytes.length,reductionPercent:Math.round(100*(1-bytes.length/original.length))});
 }
 fs.writeFileSync('../outputs/full-fix-20261113/flappy-image-optimization.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results));
}finally{await browser.close()}
