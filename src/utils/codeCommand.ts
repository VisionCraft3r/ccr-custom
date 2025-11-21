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
import path from 'path';
import fs from 'fs';
import { detectClaudeVersion, getSettingsPassMethod } from './claudeVersion';

/**
 * Creates a temporary file with settings for Claude Code
 * @param settings - The settings object to write (contains env vars, statusLine config)
 * @returns Promise<string> - The absolute path to the created temp file
 */
async function writeTempSettingsFile(settings: any): Promise<string> {
  // Get the system's temp directory
  const tempDir = os.tmpdir();

  // Generate a unique filename to avoid conflicts
  const timestamp = Date.now();
  const randomId = Math.random().toString(36).substr(2, 9);
  const filename = `ccr-settings-${timestamp}-${randomId}.json`;

  // Create the full file path
  const tempFilePath = path.join(tempDir, filename);

  // Convert settings object to JSON string
  const jsonContent = JSON.stringify(settings, null, 2);

  // Write the JSON to the file
  await fs.promises.writeFile(tempFilePath, jsonContent, 'utf-8');

  // Return the file path
  return tempFilePath;
}

/**
 * Deletes a temporary settings file
 * @param filePath - The path to the temp file to delete
 * @returns void
 */
function cleanupTempSettingsFile(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    // Silently ignore cleanup errors
  }
}

export async function executeCodeCommand(args: string[] = []) {
  // Set environment variables using shared function
  const config = await readConfigFile();
  const env = await createEnvVariables();

  // Variable to track temp file path for cleanup
  let tempSettingsPath: string | null = null;

  // Build the settings object
  const settingsFlag = {
    env
  };

  if (config?.StatusLine?.enabled) {
    settingsFlag.statusLine = {
      type: "command",
      command: "ccr statusline",
      padding: 0,
    };
  }

  // Check if user manually specified a settings mode
  let settingsMethod: 'file' | 'inline' | 'env-only' | 'auto' =
    config?.SETTINGS_MODE || 'auto';

  // If auto, detect version
  if (settingsMethod === 'auto') {
    const versionInfo = detectClaudeVersion();
    settingsMethod = getSettingsPassMethod(versionInfo);
  }

  // Pass settings using the appropriate method
  switch (settingsMethod) {
    case 'file':
      // Modern approach: file-based settings (Claude Code 2.0+)
      try {
        tempSettingsPath = await writeTempSettingsFile(settingsFlag);
        args.push('--settings', tempSettingsPath);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.warn('⚠️  Failed to create temporary settings file');
        console.warn('   Error:', errorMessage);
        console.warn('   Continuing without --settings flag\n');
      }
      break;

    case 'inline':
      // Legacy approach: inline JSON (Claude Code 1.x)
      args.push('--settings', JSON.stringify(settingsFlag));
      break;

    case 'env-only':
      // Fallback: rely on environment variables only
      console.warn('⚠️  Claude Code version does not support --settings flag');
      console.warn('   Status line features will be unavailable\n');
      break;
  }

  // Non-interactive mode for automation environments
  if (config.NON_INTERACTIVE_MODE) {
    env.CI = "true";
    env.FORCE_COLOR = "0";
    env.NODE_NO_READLINE = "1";
    env.TERM = "dumb";
  }

  // Set ANTHROPIC_SMALL_FAST_MODEL if it exists in config
  if (config?.ANTHROPIC_SMALL_FAST_MODEL) {
    env.ANTHROPIC_SMALL_FAST_MODEL = config.ANTHROPIC_SMALL_FAST_MODEL;
  }

  // Merge CCR environment variables with system environment
  // This ensures Claude Code receives both:
  // 1. System env (PATH, HOME, etc.)
  // 2. CCR env (ANTHROPIC_BASE_URL, etc.)
  const mergedEnv = {
    ...env,          // CCR-specific variables (base layer)
    ...process.env,  // System environment (overrides CCR if conflicts)
  };

  // Increment reference count when command starts
  incrementReferenceCount();

  // Execute claude command
  const claudePath = config?.CLAUDE_PATH || process.env.CLAUDE_PATH || "claude";

  const joinedArgs = args.length > 0 ? quote(args) : "";

  const stdioConfig: StdioOptions = config.NON_INTERACTIVE_MODE
    ? ["pipe", "inherit", "inherit"] // Pipe stdin for non-interactive
    : "inherit"; // Default inherited behavior

  const argsObj = minimist(args)
  const argsArr = []
  for (const [argsObjKey, argsObjValue] of Object.entries(argsObj)) {
    if (argsObjKey !== '_' && argsObj[argsObjKey]) {
      const prefix = argsObjKey.length === 1 ? '-' : '--';
      // For boolean flags, don't append the value
      if (argsObjValue === true) {
        argsArr.push(`${prefix}${argsObjKey}`);
      } else {
        argsArr.push(`${prefix}${argsObjKey} ${JSON.stringify(argsObjValue)}`);
      }
    }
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
    // Cleanup temp settings file if spawn fails
    if (tempSettingsPath) {
      cleanupTempSettingsFile(tempSettingsPath);
    }

    console.error("Failed to start claude command:", error.message);
    console.log(
      "Make sure Claude Code is installed: npm install -g @anthropic-ai/claude-code"
    );
    decrementReferenceCount();
    process.exit(1);
  });

  claudeProcess.on("close", (code) => {
    // Check if cleanup is enabled (default: true)
    const shouldCleanup = config?.CLEANUP_TEMP_SETTINGS !== false;

    // Only cleanup if we created a temp file (not for inline or env-only methods)
    if (tempSettingsPath && settingsMethod === 'file' && shouldCleanup) {
      cleanupTempSettingsFile(tempSettingsPath);
    }

    decrementReferenceCount();
    closeService();
    process.exit(code || 0);
  });
}
