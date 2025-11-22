import { spawn, type StdioOptions } from "child_process";
import { readConfigFile } from ".";
import { closeService } from "./close";
import {
  decrementReferenceCount,
  incrementReferenceCount,
} from "./processCheck";
import { quote } from 'shell-quote';
import minimist from "minimist";
import { createEnvVariables } from "./createEnvVariables";
import os from 'os';

export async function executeCodeCommand(args: string[] = []) {
  // Set environment variables using shared function
  const config = await readConfigFile();
  const env = await createEnvVariables();
  
  const settingsFlag: any = {
    env
  };

  if (config?.StatusLine?.enabled) {
    settingsFlag.statusLine = {
      type: "command",
      command: "ccr statusline",
      padding: 0,
    };
  }

  // Upstream uses inline settings. We'll do the same but ensuring env vars are also in process.env
  args.push('--settings', JSON.stringify(settingsFlag));

  // Non-interactive mode for automation environments
  if (config.NON_INTERACTIVE_MODE) {
    (env as any).CI = "true";
    (env as any).FORCE_COLOR = "0";
    (env as any).NODE_NO_READLINE = "1";
    (env as any).TERM = "dumb";
  }

  // Set ANTHROPIC_SMALL_FAST_MODEL if it exists in config
  if (config?.ANTHROPIC_SMALL_FAST_MODEL) {
    (env as any).ANTHROPIC_SMALL_FAST_MODEL = config.ANTHROPIC_SMALL_FAST_MODEL;
  }

  // Merge CCR environment variables with system environment
  // This ensures Claude Code receives both:
  // 1. System env (PATH, HOME, etc.)
  // 2. CCR env (ANTHROPIC_BASE_URL, etc.)
  const mergedEnv = {
    ...process.env,  // System environment (base layer)
    ...env,          // CCR-specific variables (overrides system env to ensure routing)
  };

  // Increment reference count when command starts
  incrementReferenceCount();

  // Execute claude command
  let claudePath = config?.CLAUDE_PATH || process.env.CLAUDE_PATH || "claude";
  
  // Use the same logic as version detection to find the correct claude executable
  if (claudePath === "claude") {
    try {
      const homeDir = os.homedir();
      const localClaudePath = `${homeDir}/.claude/local/claude`;
      const testOutput = require('child_process').execSync(`${localClaudePath} --version`, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'ignore'],
      }).trim();
      if (testOutput) {
        claudePath = localClaudePath;
      }
    } catch (e) {
      // Fallback to default
    }
  }

  const stdioConfig: StdioOptions = config.NON_INTERACTIVE_MODE
    ? ["pipe", "inherit", "inherit"] // Pipe stdin for non-interactive
    : "inherit"; // Default inherited behavior

  const argsObj = minimist(args);
  const argsArr: string[] = [];
  
  // Reconstruct arguments matching upstream logic
  for (const [argsObjKey, argsObjValue] of Object.entries(argsObj)) {
    if (argsObjKey !== '_' && argsObj[argsObjKey]) {
      const prefix = argsObjKey.length === 1 ? '-' : '--';
      if (argsObjValue === true) {
        argsArr.push(`${prefix}${argsObjKey}`);
      } else {
        // Upstream approach: combine flag and value in one string
        // JSON.stringify handles quoting for the value
        argsArr.push(`${prefix}${argsObjKey} ${JSON.stringify(argsObjValue)}`);
      }
    }
  }
  
  // Add positional arguments
  if (argsObj._ && argsObj._.length > 0) {
     // For positional args (like the prompt), we should quote them if they have spaces
     argsArr.push(...argsObj._.map(arg => quote([String(arg)])));
  }

  // Debug: Log critical env vars (without exposing full env)
  if (config?.LOG !== false) {
    console.log(`🔧 Routing via: ${mergedEnv.ANTHROPIC_BASE_URL || 'NOT SET!'}`);
  }

  const claudeProcess = spawn(
    claudePath,
    argsArr,
    {
      env: mergedEnv,  // Use merged environment (CCR + system)
      stdio: stdioConfig,
      shell: true,
    }
  );

  // Close stdin for non-interactive mode
  if (config.NON_INTERACTIVE_MODE) {
    claudeProcess.stdin?.end();
  }

  claudeProcess.on("error", (error) => {
    console.error("Failed to start claude command:", error.message);
    console.log(
      "Make sure Claude Code is installed: npm install -g @anthropic-ai/claude-code"
    );
    decrementReferenceCount();
    process.exit(1);
  });

  claudeProcess.on("close", (code) => {
    decrementReferenceCount();
    closeService();
    process.exit(code || 0);
  });
}