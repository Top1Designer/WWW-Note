const path = require('node:path');
const project = require('./package.json');

module.exports = {
  appId: 'com.fiesta.notes',
  productName: 'WWW Note',
  executableName: 'WWW Note',
  directories: { app: '.build/app', output: 'release/windows', buildResources: 'assets' },
  electronVersion: require('electron/package.json').version,
  electronDist: path.join(path.dirname(require.resolve('electron/package.json')), 'dist'),
  asar: true,
  files: ['main.cjs', 'preload.cjs', 'package.json', 'renderer/**/*', 'third-party-licenses/**/*', '!**/*.map', '!node_modules/**/*'],
  npmRebuild: false,
  nodeGypRebuild: false,
  compression: 'normal',
  forceCodeSigning: false,
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }, { target: 'portable', arch: ['x64'] }],
    icon: path.resolve('icon.ico'),
    signAndEditExecutable: true,
    signExecutable: false,
    requestedExecutionLevel: 'asInvoker',
  },
  nsis: {
    artifactName: `WWW Note-${project.version}-x64-Setup.exe`,
    oneClick: false,
    perMachine: false,
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'WWW Note',
    installerIcon: path.resolve('icon.ico'),
    uninstallerIcon: path.resolve('icon.ico'),
    deleteAppDataOnUninstall: false,
    runAfterFinish: true,
  },
  portable: {
    artifactName: `WWW Note-${project.version}-x64-Portable.exe`,
    requestExecutionLevel: 'user',
    useZip: true,
  },
};
