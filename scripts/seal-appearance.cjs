const fs=require('node:fs'),path=require('node:path');
const {Security}=require('../electron/security.cjs');
const {extractAppearance,hash}=require('../electron/starter-appearance.cjs');

function passwordFromStdin(){
  return new Promise((resolve,reject)=>{
    const input=process.stdin;let secret=[];if(input.isTTY)input.setRawMode(true);input.resume();
    const finish=(error)=>{input.off('data',read);if(input.isTTY)input.setRawMode(false);input.pause();const value=Buffer.from(secret).toString('utf8');secret.fill(0);secret=[];error?reject(error):resolve(value);};
    const read=data=>{for(const byte of data){if(byte===3){finish(new Error('Cancelled.'));return;}if(byte===10||byte===13){finish();return;}if(byte===8||byte===127)secret.pop();else secret.push(byte);}};
    input.on('data',read);
  });
}
(async()=>{
  const profile=path.join(process.env.APPDATA,'Fiesta Notes'),location=path.join(profile,'vault-location.json');
  const root=process.env.FIESTA_NOTES_HOME||(fs.existsSync(location)?JSON.parse(fs.readFileSync(location,'utf8')).folder:path.join(process.env.LOCALAPPDATA,'FiestaNotes'));
  const vault=new Security(root);
  try{
    if(vault.status().locked){process.stdout.write('PIN for local appearance export (input hidden): ');await vault.unlock(await passwordFromStdin());process.stdout.write('\n');}
    const preferences=vault.store().getPreferences(),selected=extractAppearance(preferences),out=path.resolve(__dirname,'../assets');fs.mkdirSync(out,{recursive:true});
    const preset={version:1,preferences:selected};
    if(preferences.backgroundImage){
      if(!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(preferences.backgroundImage))throw new Error('The background must be an embedded PNG.');
      const bytes=Buffer.from(preferences.backgroundImage.split(',')[1],'base64');fs.writeFileSync(path.join(out,'default-background.png'),bytes);preset.background='default-background.png';preset.backgroundSha256=hash(bytes);
    }
    fs.writeFileSync(path.join(out,'default-appearance.json'),JSON.stringify(preset,null,2)+'\n');
    console.log(JSON.stringify({appearance:selected,background:!!preset.background,output:path.join(out,'default-appearance.json')},null,2));
  }finally{vault.lock();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
