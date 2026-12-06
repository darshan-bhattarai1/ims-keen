const { spawn } = require('node:child_process');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const commands = [
  [npm, ['--prefix', 'ims-backend', 'run', 'dev']],
  [npm, ['--prefix', 'ims-frontend', 'run', 'dev']],
];
const children = commands.map(([command, args]) => spawn(command, args, { stdio: 'inherit' }));
let stopping = false;

function stop(signal) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill(signal);
}

for (const child of children) {
  child.on('error', (error) => {
    console.error(`Unable to start development service: ${error.message}`);
    stop('SIGTERM');
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    if (!stopping && code !== 0) {
      process.exitCode = code || 1;
      stop('SIGTERM');
    }
  });
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
