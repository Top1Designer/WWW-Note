const {t,lt,locale}=require('./localization.cjs');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {validateTypography}=require('./style-options.cjs');
const appearanceDefaults={font:'sans',fontSize:17,lineHeight:1.65,theme:'dark',ambientAnimation:true,backgroundBlur:12,backgroundDim:45,sidebarTransparency:0,sidebarBlur:14,backgroundColor:null,sidebarColor:null};
const keys=Object.keys(appearanceDefaults);
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');

function extractAppearance(preferences){
  const result={};for(const key of keys)result[key]=preferences[key]===undefined?appearanceDefaults[key]:preferences[key];
  return result;
}
function readStarterAppearance(directory){
  const file=path.join(directory,'default-appearance.json');if(!fs.existsSync(file))return null;
  const preset=JSON.parse(fs.readFileSync(file,'utf8'));
  if(preset.version!==1||!preset.preferences||Object.keys(preset).some(key=>!['version','preferences','background','backgroundSha256'].includes(key))||Object.keys(preset.preferences).some(key=>!keys.includes(key)))throw new Error(t('Некорректный стартовый пресет оформления.'));
  const preferences=extractAppearance(preset.preferences);
  validateTypography(preferences);
  if(!['dark','light','auto'].includes(preferences.theme)||typeof preferences.ambientAnimation!=='boolean')throw new Error(t('Некорректная тема стартового оформления.'));
  for(const [key,max]of [['backgroundBlur',40],['backgroundDim',90],['sidebarTransparency',100],['sidebarBlur',40]])if(!Number.isInteger(preferences[key])||preferences[key]<0||preferences[key]>max)throw new Error(t('Некорректные параметры стартового фона.'));
  for(const key of ['backgroundColor','sidebarColor'])if(preferences[key]!==null&&!/^#[0-9a-f]{6}$/i.test(preferences[key]))throw new Error(t('Некорректный цвет стартового оформления.'));
  if(preset.background){
    if(preset.background!=='default-background.png')throw new Error(t('Некорректный файл стартового фона.'));
    const bytes=fs.readFileSync(path.join(directory,preset.background));
    if(bytes.length>6*1024*1024||hash(bytes)!==preset.backgroundSha256||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new Error(t('Повреждён стартовый фон.'));
    preferences.backgroundImage='data:image/png;base64,'+bytes.toString('base64');preferences.backgroundName=t('Фон WWW Note');
  }
  return preferences;
}
function seedFreshAppearance(store,directory){
  if(fs.existsSync(store.file)||fs.existsSync(store.preferencesFile))return false;
  const preferences=readStarterAppearance(directory);if(!preferences)return false;
  store.savePreferences(preferences);return true;
}
module.exports={extractAppearance,readStarterAppearance,seedFreshAppearance,hash,appearanceDefaults};
