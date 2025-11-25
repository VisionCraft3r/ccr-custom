#!/usr/bin/env node

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('Building Claude Code Router Custom...');

try {
  // Build the main CLI application
  console.log('Building CLI application...');
  execSync('npx esbuild src/cli.ts --bundle --platform=node --packages=external --outfile=dist/cli.js', { stdio: 'inherit' });
  
  // Build CLI wrappers
  console.log('Building CLI wrappers...');
  execSync('npx shx mkdir -p dist/wrappers', { stdio: 'inherit' });
  const wrappers = [
    { src: 'src/wrappers/gemini.ts', out: 'dist/wrappers/gemini.js' },
    { src: 'src/wrappers/codex.ts', out: 'dist/wrappers/codex.js' },
  ];
  wrappers.forEach(({ src, out }) => {
    execSync(`npx esbuild ${src} --bundle --platform=node --packages=external --outfile=${out}`, { stdio: 'inherit' });
  });
  
  // Copy the tiktoken WASM file
  console.log('Copying tiktoken WASM file...');
  execSync('npx shx cp node_modules/tiktoken/tiktoken_bg.wasm dist/tiktoken_bg.wasm', { stdio: 'inherit' });
  
  // Build the UI
  console.log('Building UI...');
  // Check if node_modules exists in ui directory, if not install dependencies
  if (!fs.existsSync('ui/node_modules')) {
    console.log('Installing UI dependencies...');
    execSync('cd ui && npm install', { stdio: 'inherit' });
  }
  execSync('cd ui && npm run build', { stdio: 'inherit' });
  
  // Copy the built UI index.html to dist
  console.log('Copying UI build artifacts...');
  execSync('npx shx cp ui/dist/index.html dist/index.html', { stdio: 'inherit' });
  
  console.log('Build completed successfully!');
} catch (error) {
  console.error('Build failed:', error.message);
  process.exit(1);
}