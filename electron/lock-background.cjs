const {t,lt,locale}=require('./localization.cjs');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const vaultId=folder=>digest(path.resolve(folder).toLowerCase());

// Sliding box filters approximate a Gaussian without adding a native dependency.
// Only this reduced, blurred preview is stored outside the encrypted vault.
function blurBitmap(bitmap,width,height,radius=10){
  let pixels=Buffer.from(bitmap);const span=radius*2+1;
  for(let pass=0;pass<3;pass++){
    let next=Buffer.alloc(pixels.length);
    for(let y=0;y<height;y++){
      const sums=[0,0,0,0],row=y*width*4;
      for(let offset=-radius;offset<=radius;offset++){const index=row+Math.max(0,Math.min(width-1,offset))*4;for(let c=0;c<4;c++)sums[c]+=pixels[index+c];}
      for(let x=0;x<width;x++){const index=row+x*4,remove=row+Math.max(0,x-radius)*4,add=row+Math.min(width-1,x+radius+1)*4;for(let c=0;c<4;c++){next[index+c]=Math.round(sums[c]/span);sums[c]+=pixels[add+c]-pixels[remove+c];}}
    }
    pixels=next;next=Buffer.alloc(pixels.length);
    for(let x=0;x<width;x++){
      const sums=[0,0,0,0];for(let offset=-radius;offset<=radius;offset++){const index=(Math.max(0,Math.min(height-1,offset))*width+x)*4;for(let c=0;c<4;c++)sums[c]+=pixels[index+c];}
      for(let y=0;y<height;y++){const index=(y*width+x)*4,remove=(Math.max(0,y-radius)*width+x)*4,add=(Math.min(height-1,y+radius+1)*width+x)*4;for(let c=0;c<4;c++){next[index+c]=Math.round(sums[c]/span);sums[c]+=pixels[add+c]-pixels[remove+c];}}
    }
    pixels=next;
  }
  return pixels;
}
function readCache(file,folder){
  try{if(fs.statSync(file).size>4*1024*1024)return null;const value=JSON.parse(fs.readFileSync(file,'utf8'));if(value.vault!==vaultId(folder)||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.image||''))return null;return value;}catch{return null;}
}
function updateCache(file,folder,source,nativeImage){
  if(!source){fs.rmSync(file,{force:true});return null;}
  const fingerprint=digest(source),previous=readCache(file,folder);if(previous?.fingerprint===fingerprint)return previous.image;
  let image=nativeImage.createFromDataURL(source);if(image.isEmpty())throw new Error(t('Не удалось подготовить фон блокировки.'));const size=image.getSize(),scale=Math.min(1,1280/Math.max(size.width,size.height));
  if(scale<1)image=image.resize({width:Math.max(1,Math.round(size.width*scale)),height:Math.max(1,Math.round(size.height*scale)),quality:'best'});
  const {width,height}=image.getSize(),pixels=blurBitmap(image.toBitmap(),width,height),preview=nativeImage.createFromBitmap(pixels,{width,height}),data='data:image/jpeg;base64,'+preview.toJPEG(82).toString('base64');
  const temp=file+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(temp,JSON.stringify({vault:vaultId(folder),fingerprint,image:data}));fs.renameSync(temp,file);return data;
}
module.exports={blurBitmap,readCache,updateCache,vaultId};
