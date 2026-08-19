#!/usr/bin/env node
require('child_process').spawn('node', ['server.js'], {
  cwd: __dirname,
  stdio: 'inherit'
});
