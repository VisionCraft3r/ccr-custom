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
    // Run 'claude --version' command
    const output = execSync('claude --version', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();

    // Extract version number using regex
    const versionMatch = output.match(/(\d+\.\d+\.\d+)/);

    if (!versionMatch) {
      return null;
    }

    const version = versionMatch[1];

    // Determine capabilities based on version
    // Claude Code 2.0.0+ requires file path for --settings
    const supportsSettingsFile = semver.gte(version, '2.0.0');

    // Older versions (1.x) support inline JSON
    const supportsInlineSettings = semver.lt(version, '2.0.0');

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
    // Version detection failed, assume modern version
    // This is the safe default for new installs
    return 'file';
  }

  if (versionInfo.supportsSettingsFile) {
    // Claude Code 2.0.0+
    return 'file';
  }

  if (versionInfo.supportsInlineSettings) {
    // Claude Code 1.x
    return 'inline';
  }

  // Very old version or unknown - fallback to env vars only
  return 'env-only';
}
