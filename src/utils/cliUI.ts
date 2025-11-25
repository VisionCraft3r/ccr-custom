import { select, input } from '@inquirer/prompts';
import { isServiceRunning, cleanupPidFile } from './processCheck';
import { showStatus } from './status';
import { runModelSelector } from './modelSelector';
import { projectManager } from './projectManager';
import { activateCommand } from './activateCommand';
import { version } from '../../package.json';
import { spawn, exec } from 'child_process';
import { join } from 'path';
import { readFileSync, existsSync } from 'fs';
import { PID_FILE, REFERENCE_COUNT_FILE } from '../constants';
import fs from 'fs';

const RESET = "\x1B[0m";
const BOLD = "\x1B[1m";
const DIM = "\x1B[2m";
const ITALIC = "\x1B[3m";

const CYAN = "\x1B[36m";
const BOLDCYAN = "\x1B[1m\x1B[36m";
const GREEN = "\x1B[32m";
const BOLDGREEN = "\x1B[1m\x1B[32m";
const YELLOW = "\x1B[33m";
const BOLDYELLOW = "\x1B[1m\x1B[33m";
const MAGENTA = "\x1B[35m";
const BOLDMAGENTA = "\x1B[1m\x1B[35m";
const WHITE = "\x1B[37m";
const BOLDWHITE = "\x1B[1m\x1B[37m";

function center(text: string, width: number = 78): string {
  const visibleLength = text.replace(/\x1B\[\d+m/g, '').length;
  if (visibleLength >= width) return text;
  const leftPad = Math.floor((width - visibleLength) / 2);
  const rightPad = width - visibleLength - leftPad;
  return ' '.repeat(leftPad) + text + ' '.repeat(rightPad);
}

function padRight(text: string, width: number): string {
  const visibleLength = text.replace(/\x1B\[\d+m/g, '').length;
  if (visibleLength >= width) return text;
  return text + ' '.repeat(width - visibleLength);
}

export function displayHeader(): void {
  console.clear();
  
  // ASCII Art for "CCR CUSTOM" - fixed width 74 chars
  const r1 = "  ______  ______  ____     ______                 __                      ";
  const r2 = " / ____/ / ____/ / __ \\   / ____/ __  __ _____ / /_ ____   ____ ___       ";
  const r3 = "/ /     / /     / /_/ /  / /     / / / // ___// __// __ \\ / __ `__ \\      ";
  const r4 = "/ /___  / /___  / _, _/  / /___  / /_/ /(__  )/ /_ / /_/ // / / / / /     ";
  const r5 = "\\____/  \\____/ /_/ |_|   \\____/  \\__,_//____/ \\__/ \\____//_/ /_/ /_/      ";

  // Box drawing
  const top    = `${BOLDCYAN}╔${'═'.repeat(78)}╗${RESET}`;
  const bottom = `${BOLDCYAN}╚${'═'.repeat(78)}╝${RESET}`;
  const empty  = `${BOLDCYAN}║${RESET}${' '.repeat(78)}${BOLDCYAN}║${RESET}`;
  
  // Helper to wrap a line in the box
  const wrap = (content: string) => `${BOLDCYAN}║${RESET}${content}${BOLDCYAN}║${RESET}`;

  // Build header
  console.log(top);
  console.log(empty);
  console.log(wrap(`  ${BOLDMAGENTA}${r1}${RESET}  `));
  console.log(wrap(`  ${BOLDMAGENTA}${r2}${RESET}  `));
  console.log(wrap(`  ${BOLDMAGENTA}${r3}${RESET}  `));
  console.log(wrap(`  ${BOLDMAGENTA}${r4}${RESET}  `));
  console.log(wrap(`  ${BOLDMAGENTA}${r5}${RESET}  `));
  console.log(empty);
  
  const versionText = `${BOLDWHITE}Claude Code Router Custom${RESET} ${DIM}v${version}${RESET}`;
  console.log(wrap(center(versionText, 78)));
  
  console.log(empty);
  console.log(bottom);
  console.log();
  
  // Sophisticated Description Design
  console.log(`${BOLDCYAN}┌──────────────────────────────────────────────────────────────────────────────┐${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${BOLDWHITE}ABOUT${RESET}                                                                       ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${DIM}A powerful custom version of Claude Code Router specifically designed for   ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${DIM}the ${BOLD}BMAD${RESET}${DIM} (Build, Manage, and Deploy) community.                           ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}                                                                            ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${BOLDWHITE}FEATURES${RESET}                                                                    ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${GREEN}◆${RESET} ${BOLD}Automatic Agent Detection${RESET}     ${DIM}.bmad/bmm/agents/ scanning${RESET}                 ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${GREEN}◆${RESET} ${BOLD}Intelligent Model Routing${RESET}     ${DIM}Per-agent configuration & caching${RESET}          ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${GREEN}◆${RESET} ${BOLD}Enhanced Project Control${RESET}      ${DIM}CLI & Web UI management tools${RESET}              ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}│${RESET}  ${GREEN}◆${RESET} ${BOLD}Identity Reporting${RESET}            ${DIM}Active model visibility${RESET}                    ${BOLDCYAN}│${RESET}`);
  console.log(`${BOLDCYAN}└──────────────────────────────────────────────────────────────────────────────┘${RESET}`);
  console.log();
}

export async function showMainMenu(): Promise<void> {
  displayHeader();
  const isRunning = await isServiceRunning();
  const status = isRunning ? `${GREEN}● Running${RESET}` : `${YELLOW}○ Stopped${RESET}`;
  
  // Centered status line
  console.log(center(`${BOLDYELLOW}Service Status:${RESET} ${status}`, 80));
  console.log();

  const choice = await select({
    message: `${BOLDCYAN}Select an action:${RESET}`,
    choices: [
      { name: `${GREEN}▶${RESET}  Start Server`, value: 'start' },
      { name: `${YELLOW}■${RESET}  Stop Server`, value: 'stop' },
      { name: `${CYAN}↻${RESET}  Restart Server`, value: 'restart' },
      { name: `${BOLDCYAN}📊${RESET} Show Status`, value: 'status' },
      { name: `${MAGENTA}⚙️${RESET}  Manage Models`, value: 'model' },
      { name: `${CYAN}📁${RESET} Manage Projects`, value: 'project' },
      { name: `${GREEN}🌐${RESET} Open Web UI`, value: 'ui' },
      { name: `${YELLOW}🔧${RESET} Activate Environment`, value: 'activate' },
      { name: `${DIM}ℹ️${RESET}  Show Version`, value: 'version' },
      { name: `${DIM}❌${RESET} Exit`, value: 'exit' },
    ],
    pageSize: 12
  });
  await handleMenuChoice(choice);
}

async function handleMenuChoice(choice: string): Promise<void> {
  switch (choice) {
    case 'start':
      await handleStart();
      break;
    case 'stop':
      await handleStop();
      break;
    case 'restart':
      await handleRestart();
      break;
    case 'status':
      await showStatus();
      console.log(`\n${DIM}Press Enter to return to menu...${RESET}`);
      await input({ message: '' });
      await showMainMenu();
      break;
    case 'model':
      await runModelSelector();
      console.log(`\n${DIM}Press Enter to return to menu...${RESET}`);
      await input({ message: '' });
      await showMainMenu();
      break;
    case 'project':
      await handleProjectMenu();
      break;
    case 'ui':
      await handleUI();
      break;
    case 'activate':
      await activateCommand();
      console.log(`\n${DIM}Press Enter to return to menu...${RESET}`);
      await input({ message: '' });
      await showMainMenu();
      break;
    case 'version':
      console.log(`\n${BOLDCYAN}CCR Custom Version:${RESET} ${GREEN}${version}${RESET}\n`);
      console.log(`${DIM}Press Enter to return to menu...${RESET}`);
      await input({ message: '' });
      await showMainMenu();
      break;
    case 'exit':
      console.log(`\n${GREEN}Goodbye!${RESET}\n`);
      process.exit(0);
  }
}

async function waitForService(
  timeout = 10000,
  initialDelay = 1000
): Promise<boolean> {
  // Wait for an initial period to let the service initialize
  await new Promise((resolve) => setTimeout(resolve, initialDelay));

  const startTime = Date.now();
  while (Date.now() - startTime < timeout) {
    const isRunning = await isServiceRunning();
    if (isRunning) {
      // Wait for an additional short period to ensure service is fully ready
      await new Promise((resolve) => setTimeout(resolve, 500));
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function handleStart(): Promise<void> {
  const isRunning = await isServiceRunning();
  if (isRunning) {
    console.log(`\n${YELLOW}⚠${RESET} Service is already running.\n`);
    console.log(`${DIM}Press Enter to return to menu...${RESET}`);
    await input({ message: '' });
    await showMainMenu();
    return;
  }
  console.log(`\n${BOLDGREEN}Starting server...${RESET}\n`);
  // Use process.argv[1] to get the actual CLI path (dist/cli.js)
  const cliPath = process.argv[1];
  const startProcess = spawn('node', [cliPath, 'start'], {
    detached: true,
    stdio: 'ignore',
  });
  startProcess.on('error', (error) => {
    console.error(`\n${YELLOW}✗${RESET} Failed to start: ${error.message}\n`);
    console.log(`${DIM}Press Enter to return to menu...${RESET}`);
    return;
  });
  startProcess.unref();
  
  // Wait and verify service actually started
  if (await waitForService()) {
    console.log(`${GREEN}✓${RESET} Service started successfully.\n`);
  } else {
    console.log(`${YELLOW}⚠${RESET} Service startup timeout. Please check status or try again.\n`);
  }
  console.log(`${DIM}Press Enter to return to menu...${RESET}`);
  await input({ message: '' });
  await showMainMenu();
}

async function handleStop(): Promise<void> {
  try {
    const pid = parseInt(readFileSync(PID_FILE, 'utf-8'));
    process.kill(pid);
    cleanupPidFile();
    if (existsSync(REFERENCE_COUNT_FILE)) {
      try {
        fs.unlinkSync(REFERENCE_COUNT_FILE);
      } catch (e) {}
    }
    console.log(`\n${GREEN}✓${RESET} Service stopped successfully.\n`);
  } catch (e) {
    console.log(`\n${YELLOW}⚠${RESET} Service was not running or already stopped.\n`);
    cleanupPidFile();
  }
  console.log(`${DIM}Press Enter to return to menu...${RESET}`);
  await input({ message: '' });
  await showMainMenu();
}

async function handleRestart(): Promise<void> {
  try {
    const pid = parseInt(readFileSync(PID_FILE, 'utf-8'));
    process.kill(pid);
    cleanupPidFile();
    if (existsSync(REFERENCE_COUNT_FILE)) {
      try {
        fs.unlinkSync(REFERENCE_COUNT_FILE);
      } catch (e) {}
    }
    console.log(`\n${YELLOW}Service stopped.${RESET}`);
  } catch (e) {
    cleanupPidFile();
  }
  console.log(`${GREEN}Starting service...${RESET}\n`);
  // Use process.argv[1] to get the actual CLI path (dist/cli.js)
  const cliPath = process.argv[1];
  const startProcess = spawn('node', [cliPath, 'start'], {
    detached: true,
    stdio: 'ignore',
  });
  startProcess.on('error', (error) => {
    console.error(`\n${YELLOW}✗${RESET} Failed to start: ${error.message}\n`);
    console.log(`${DIM}Press Enter to return to menu...${RESET}`);
    return;
  });
  startProcess.unref();
  
  // Wait and verify service actually started
  if (await waitForService()) {
    console.log(`${GREEN}✓${RESET} Service restarted successfully.\n`);
  } else {
    console.log(`${YELLOW}⚠${RESET} Service startup timeout. Please check status or try again.\n`);
  }
  console.log(`${DIM}Press Enter to return to menu...${RESET}`);
  await input({ message: '' });
  await showMainMenu();
}

async function handleProjectMenu(): Promise<void> {
  const choice = await select({
    message: `${BOLDCYAN}Project Management:${RESET}`,
    choices: [
      { name: `${GREEN}+${RESET} Add Project`, value: 'add' },
      { name: `${CYAN}📋${RESET} List Projects`, value: 'list' },
      { name: `${YELLOW}🔍${RESET} Scan Project`, value: 'scan' },
      { name: `${DIM}←${RESET} Back to Main Menu`, value: 'back' },
    ],
  });
  if (choice === 'add') {
    const path = await input({ message: `${BOLDYELLOW}Enter project path:${RESET}`, default: '.' });
    try {
      const project = await projectManager.addProject(path);
      console.log(`\n${GREEN}✓${RESET} Project added: ${BOLD}${project.name}${RESET}`);
      console.log(`${DIM}  Path: ${project.path}${RESET}`);
      console.log(`${DIM}  Agents found: ${Object.keys(project.agents).length}${RESET}\n`);
    } catch (e: any) {
      console.error(`\n${YELLOW}✗${RESET} Failed: ${e.message}\n`);
    }
    console.log(`${DIM}Press Enter to continue...${RESET}`);
    await input({ message: '' });
    await handleProjectMenu();
  } else if (choice === 'list') {
    try {
      const projects = await projectManager.getProjects();
      if (projects.length === 0) {
        console.log(`\n${DIM}No projects found.${RESET}\n`);
      } else {
        console.log(`\n${BOLDCYAN}Projects:${RESET}\n`);
        for (const p of projects) {
          console.log(`${GREEN}•${RESET} ${BOLD}${p.name}${RESET} (${DIM}${p.id}${RESET})`);
          console.log(`${DIM}  Path: ${p.path}${RESET}`);
          console.log(`${DIM}  Agents: ${Object.keys(p.agents).length}${RESET}\n`);
        }
      }
    } catch (e: any) {
      console.error(`\n${YELLOW}✗${RESET} Failed: ${e.message}\n`);
    }
    console.log(`${DIM}Press Enter to continue...${RESET}`);
    await input({ message: '' });
    await handleProjectMenu();
  } else if (choice === 'scan') {
    const idOrPath = await input({ message: `${BOLDYELLOW}Enter project ID or path:${RESET}` });
    try {
      const project = await projectManager.scanProject(idOrPath);
      console.log(`\n${GREEN}✓${RESET} Project scanned: ${BOLD}${project.name}${RESET}`);
      console.log(`${DIM}  Agents: ${Object.keys(project.agents).length}${RESET}\n`);
    } catch (e: any) {
      console.error(`\n${YELLOW}✗${RESET} Failed: ${e.message}\n`);
    }
    console.log(`${DIM}Press Enter to continue...${RESET}`);
    await input({ message: '' });
    await handleProjectMenu();
  } else {
    await showMainMenu();
  }
}

async function handleUI(): Promise<void> {
  const isRunning = await isServiceRunning();
  if (!isRunning) {
    console.log(`\n${YELLOW}Service not running, starting...${RESET}\n`);
    // Use process.argv[1] to get the actual CLI path (dist/cli.js)
    const cliPath = process.argv[1];
    const startProcess = spawn('node', [cliPath, 'start'], {
      detached: true,
      stdio: 'ignore',
    });
    startProcess.on('error', (error) => {
      console.error(`\n${YELLOW}✗${RESET} Failed: ${error.message}\n`);
      console.log(`${DIM}Press Enter to return to menu...${RESET}`);
      return;
    });
    startProcess.unref();
    // Wait and verify service actually started
    if (!(await waitForService())) {
      console.log(`${YELLOW}⚠${RESET} Service startup timeout. Please check status.\n`);
    }
  }
  const { getServiceInfo } = await import('./processCheck');
  const serviceInfo = await getServiceInfo();
  const uiUrl = `${serviceInfo.endpoint}/ui/`;
  console.log(`\n${GREEN}Opening UI at:${RESET} ${CYAN}${uiUrl}${RESET}\n`);
  const platform = process.platform;
  let openCommand = '';
  if (platform === 'win32') {
    openCommand = `start ${uiUrl}`;
  } else if (platform === 'darwin') {
    openCommand = `open ${uiUrl}`;
  } else if (platform === 'linux') {
    openCommand = `xdg-open ${uiUrl}`;
  }
  const { exec } = await import('child_process');
  exec(openCommand, (error) => {
    if (error) {
      console.error(`\n${YELLOW}✗${RESET} Failed to open browser: ${error.message}\n`);
    }
  });
  console.log(`${DIM}Press Enter to return to menu...${RESET}`);
  await input({ message: '' });
  await showMainMenu();
}
