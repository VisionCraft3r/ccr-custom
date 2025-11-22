import { execSync } from 'child_process';
import semver from 'semver';

/**
 * Information about the installed Claude Code version
 */
export interface ClaudeVersionInfo {
  version: string;  // e.g., "2.0.49"
  supportsSettingsFile: boolean;  // true for 2.0.0+
  supportsInlineSettings: boolean;  // true for pre-2.0.0
}

/**
 * Detects which version of Claude Code is installed
 * @returns ClaudeVersionInfo object or null if detection fails
 */
export function detectClaudeVersion(): ClaudeVersionInfo | null {
  try {
    // Try multiple ways to find the correct claude executable
    let claudePath = 'claude';

    // First try to resolve the actual path
    try {
      const whichOutput = execSync('which claude', { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'ignore'] }).trim();
      if (whichOutput) {
        claudePath = whichOutput;
      }
    } catch (e) {
      // Fallback to 'claude'
    }

    // Try the .claude/local/claude path specifically (macOS default location)
    const homeDir = require('os').homedir();
    const localClaudePath = `${homeDir}/.claude/local/claude`;
    try {
      const testOutput = execSync(`${localClaudePath} --version`, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'ignore'],
      }).trim();
      // If this path works, use it
      if (testOutput) {
        claudePath = localClaudePath;
      }
    } catch (e) {
      // Fallback to default
    }

    // Run 'claude --version' command
    const output = execSync(`${claudePath} --version`, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 5000, // 5 second timeout
    }).trim();

    // Extract version number using regex - try multiple patterns
    let versionMatch = output.match(/(\d+\.\d+\.\d+)/);
    
    // If no match, try pattern without patch version
    if (!versionMatch) {
      versionMatch = output.match(/(\d+\.\d+)/);
      if (versionMatch) {
        // Add .0 if only major.minor found
        versionMatch[1] = `${versionMatch[1]}.0`;
      }
    }

    if (!versionMatch) {
      return null;
    }

    const version = versionMatch[1];

    // Determine capabilities based on version
    // Claude Code 2.0.0+ requires file path for --settings
    const supportsSettingsFile = semver.gte(version, '2.0.0');

    // Versions 1.0.0+ support inline JSON settings
    // Versions < 1.0.0 (like 0.50) don't support --settings at all
    const supportsInlineSettings = semver.gte(version, '1.0.0') && semver.lt(version, '2.0.0');

    return {
      version,
      supportsSettingsFile,
      supportsInlineSettings,
    };
  } catch (error) {
    // Claude Code not found or command failed
    return null;
  }
}

/**
 * Determines which method to use for passing settings
 * @param versionInfo - Detected version info (or null)
 * @returns 'file' | 'inline' | 'env-only'
 */
export function getSettingsPassMethod(
  versionInfo: ClaudeVersionInfo | null
): 'file' | 'inline' | 'env-only' {
  if (!versionInfo) {
    // Version detection failed - be conservative and use env-only
    // This avoids breaking on versions that don't support --settings
    return 'env-only';
  }

  if (versionInfo.supportsSettingsFile) {
    // Claude Code 2.0.0+
    return 'file';
  }

  if (versionInfo.supportsInlineSettings) {
    // Claude Code 1.x
    return 'inline';
  }

  // Versions < 1.0.0 (like 0.50) don't support --settings
  // Environment variables are set via process.env when spawning, so this is safe
  return 'env-only';
}
