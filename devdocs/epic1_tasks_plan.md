# <“ JUNIOR DEVELOPER-FRIENDLY IMPLEMENTATION GUIDE
# Claude Code 2.0.49 Compatibility Fix

## =Ú Prerequisites & Learning Resources

Before starting, familiarize yourself with these technologies:

### Core Technologies
| Technology | What it is | Documentation | Why we use it |
|------------|-----------|---------------|---------------|
| **Node.js** | JavaScript runtime | [Node.js Docs](https://nodejs.org/docs/latest/api/) | Server-side JavaScript execution |
| **TypeScript** | Typed JavaScript | [TypeScript Handbook](https://www.typescriptlang.org/docs/) | Type safety and better IDE support |
| **Fastify** | Web framework | [Fastify Docs](https://fastify.dev/docs/latest/) | HTTP server for routing requests |
| **child_process** | Node.js module | [child_process API](https://nodejs.org/api/child_process.html) | Spawn Claude Code CLI process |
| **fs/promises** | File system API | [fs.promises API](https://nodejs.org/api/fs.html#promises-api) | Async file operations |
| **os** | Operating system utilities | [os API](https://nodejs.org/api/os.html) | Cross-platform path handling |
| **path** | Path manipulation | [path API](https://nodejs.org/api/path.html) | File path construction |

### Development Tools
- **Git**: Version control - [Git Docs](https://git-scm.com/doc)
- **npm**: Package manager - [npm Docs](https://docs.npmjs.com/)
- **Jest**: Testing framework - [Jest Docs](https://jestjs.io/docs/getting-started)

---

## =Ê ROOT CAUSE ANALYSIS

### The Problem
**Current Implementation** (`src/utils/codeCommand.ts:27`):
```javascript
args.push('--settings', `${JSON.stringify(settingsFlag)}`);
```

**Issue**: The code passes settings as an **inline JSON string**, but Claude Code 2.0.49's `--settings` flag expects a **FILE PATH** to a JSON file, not inline JSON.

### What Breaks
1. **Status line integration** - The `ccr statusline` command configuration can't be passed
2. **Environment variable propagation** - Custom env vars don't reach Claude Code
3. **All CCR features** - Routing, model switching, and custom configurations fail silently

---

## <¯ PHASE 1: CORE COMPATIBILITY FIX

### **TASK 1.1: Create Temporary Settings File Function**

This task creates a function that writes settings to a temporary file instead of passing them as a string.

#### Step 1.1.1: Add Required Imports
**File**: `src/utils/codeCommand.ts`

**What to do**: Add these imports at the top of the file

```typescript
import os from 'os';  // For getting temp directory
import path from 'path';  // For joining file paths
import fs from 'fs';  // For file operations
```

**Documentation**:
- [os.tmpdir()](https://nodejs.org/api/os.html#ostmpdir) - Returns the operating system's default directory for temporary files
- [path.join()](https://nodejs.org/api/path.html#pathjoinpaths) - Joins path segments into one path
- [fs.promises.writeFile()](https://nodejs.org/api/fs.html#fspromiseswritefilefile-data-options) - Asynchronously writes data to a file

**Why**: We need these modules to create temporary files in a cross-platform way (works on Windows, Mac, Linux).

---

#### Step 1.1.2: Create the Temporary File Writing Function
**File**: `src/utils/codeCommand.ts`

**What to do**: Add this function before `executeCodeCommand`:

```typescript
/**
 * Creates a temporary file with settings for Claude Code
 * @param settings - The settings object to write (contains env vars, statusLine config)
 * @returns Promise<string> - The absolute path to the created temp file
 */
async function writeTempSettingsFile(settings: any): Promise<string> {
  // Step 1: Get the system's temp directory
  // On Windows: C:\Users\username\AppData\Local\Temp
  // On Mac/Linux: /tmp
  const tempDir = os.tmpdir();

  // Step 2: Generate a unique filename to avoid conflicts
  // Format: ccr-settings-1234567890-abc123xyz.json
  const timestamp = Date.now(); // Current time in milliseconds
  const randomId = Math.random().toString(36).substr(2, 9); // Random string
  const filename = `ccr-settings-${timestamp}-${randomId}.json`;

  // Step 3: Create the full file path
  const tempFilePath = path.join(tempDir, filename);

  // Step 4: Convert settings object to pretty JSON string
  // null, 2 means: no replacer function, 2 spaces for indentation
  const jsonContent = JSON.stringify(settings, null, 2);

  // Step 5: Write the JSON to the file
  // 'utf-8' ensures text is saved correctly across platforms
  await fs.promises.writeFile(tempFilePath, jsonContent, 'utf-8');

  // Step 6: Return the file path so we can pass it to --settings
  return tempFilePath;
}
```

**Documentation**:
- [Date.now()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/now) - Returns milliseconds since Unix epoch
- [Math.random()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/random) - Generates random number between 0 and 1
- [String.toString(36)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/toString) - Converts number to base-36 string (0-9, a-z)
- [JSON.stringify()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify) - Converts JavaScript object to JSON string

**Why we use timestamps + random IDs**:
- If two `ccr code` commands run at the same time, they need different filenames
- Timestamp ensures uniqueness across time
- Random ID ensures uniqueness if called multiple times in the same millisecond

---

#### Step 1.1.3: Create the Cleanup Function
**File**: `src/utils/codeCommand.ts`

**What to do**: Add this function after `writeTempSettingsFile`:

```typescript
/**
 * Deletes a temporary settings file
 * @param filePath - The path to the temp file to delete
 * @returns void - Doesn't return anything
 */
function cleanupTempSettingsFile(filePath: string): void {
  try {
    // Step 1: Check if the file exists before trying to delete
    if (fs.existsSync(filePath)) {
      // Step 2: Delete the file synchronously
      // We use sync here because cleanup happens in process exit handlers
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    // Step 3: If deletion fails, ignore the error
    // The OS will eventually clean up /tmp anyway
    // We don't want cleanup errors to crash the program
  }
}
```

**Documentation**:
- [fs.existsSync()](https://nodejs.org/api/fs.html#fsexistssyncpath) - Synchronously checks if file exists
- [fs.unlinkSync()](https://nodejs.org/api/fs.html#fsunlinksyncpath) - Synchronously deletes a file
- [try...catch](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/try...catch) - Handles errors without crashing

**Why synchronous instead of async?**:
- This runs during process exit (when Claude Code finishes)
- At that point, async operations might not complete
- Sync ensures the file is deleted before the process ends

---

### **TASK 1.2: Modify executeCodeCommand Function**

Now we'll update the main function that runs Claude Code to use our new temp file approach.

#### Step 1.2.1: Add Variable for Temp File Path
**File**: `src/utils/codeCommand.ts`

**What to do**: Find the `executeCodeCommand` function and add a variable to track the temp file:

**Find this code** (around line 13):
```typescript
export async function executeCodeCommand(args: string[] = []) {
  // Set environment variables using shared function
  const config = await readConfigFile();
  const env = await createEnvVariables();
```

**Add this line** after `const env = ...`:
```typescript
  // NEW: Variable to track temp file path for cleanup
  let tempSettingsPath: string | null = null;
```

**Why**: We need to remember the file path so we can delete it later when Claude Code finishes.

---

#### Step 1.2.2: Replace Inline Settings with File-Based Settings
**File**: `src/utils/codeCommand.ts`

**Find this code** (around line 17-27):
```typescript
const settingsFlag = {
  env
};
if (config?.StatusLine?.enabled) {
  settingsFlag.statusLine = {
    type: "command",
    command: "ccr statusline",
    padding: 0,
  }
}
args.push('--settings', `${JSON.stringify(settingsFlag)}`);
```

**Replace with**:
```typescript
// Step 1: Build the settings object (same as before)
const settingsFlag = {
  env  // Environment variables (ANTHROPIC_BASE_URL, etc.)
};

// Step 2: Add status line config if enabled
if (config?.StatusLine?.enabled) {
  settingsFlag.statusLine = {
    type: "command",
    command: "ccr statusline",
    padding: 0,
  };
}

// Step 3: Write settings to temp file and pass to Claude Code
try {
  // Create the temp file
  tempSettingsPath = await writeTempSettingsFile(settingsFlag);

  // Pass the FILE PATH to --settings (not the JSON string!)
  args.push('--settings', tempSettingsPath);

  console.log(`=Ä Created settings file: ${tempSettingsPath}`);
} catch (error) {
  // If temp file creation fails, warn but continue
  const errorMessage = error instanceof Error ? error.message : String(error);

  console.warn('   Failed to create temporary settings file');
  console.warn('   Error:', errorMessage);
  console.warn('   Continuing without --settings flag');
  console.warn('   Status line features will be unavailable\n');
}
```

**What changed**:
- L Old: `args.push('--settings', JSON.stringify(settingsFlag))`
-  New: `args.push('--settings', tempSettingsPath)` (file path, not JSON!)

---

#### Step 1.2.3: Add Cleanup on Process Exit
**File**: `src/utils/codeCommand.ts`

**Find this code** (around line 91-95):
```typescript
claudeProcess.on("close", (code) => {
  decrementReferenceCount();
  closeService();
  process.exit(code || 0);
});
```

**Replace with**:
```typescript
claudeProcess.on("close", (code) => {
  // NEW: Cleanup temp settings file before exiting
  if (tempSettingsPath) {
    cleanupTempSettingsFile(tempSettingsPath);
  }

  // Existing cleanup code
  decrementReferenceCount();
  closeService();
  process.exit(code || 0);
});
```

---

#### Step 1.2.4: Add Cleanup on Error
**File**: `src/utils/codeCommand.ts`

**Find this code** (around line 82-89):
```typescript
claudeProcess.on("error", (error) => {
  console.error("Failed to start claude command:", error.message);
  console.log(
    "Make sure Claude Code is installed: npm install -g @anthropic-ai/claude-code"
  );
  decrementReferenceCount();
  process.exit(1);
});
```

**Replace with**:
```typescript
claudeProcess.on("error", (error) => {
  // NEW: Cleanup temp settings file if spawn fails
  if (tempSettingsPath) {
    cleanupTempSettingsFile(tempSettingsPath);
  }

  // Existing error handling
  console.error("Failed to start claude command:", error.message);
  console.log(
    "Make sure Claude Code is installed: npm install -g @anthropic-ai/claude-code"
  );
  decrementReferenceCount();
  process.exit(1);
});
```

---

## <¯ PHASE 2: ENHANCED ENVIRONMENT VARIABLE HANDLING

### **TASK 2.1: Fix Environment Variable Injection**

Currently, the spawned Claude Code process doesn't receive the CCR environment variables (like `ANTHROPIC_BASE_URL`). We need to merge them.

#### Step 2.1.1: Merge Environment Variables
**File**: `src/utils/codeCommand.ts`

**Find this section** (around line 29-40):
```typescript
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
```

**Add this code** after the above section:
```typescript
// NEW: Merge CCR environment variables with system environment
// This ensures Claude Code receives both:
// 1. System env (PATH, HOME, etc.)
// 2. CCR env (ANTHROPIC_BASE_URL, etc.)
const mergedEnv = {
  ...env,          // CCR-specific variables (base layer)
  ...process.env,  // System environment (overrides CCR if conflicts)
};

// Why this order? User's shell env should take precedence over config
// Example: If user sets ANTHROPIC_BASE_URL in their shell, it wins
```

**Documentation**:
- [Spread syntax (...)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Spread_syntax) - Expands object properties
- [Object merging](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Object_initializer#spread_in_object_literals) - Later properties override earlier ones

---

#### Step 2.1.2: Use Merged Environment in spawn()
**File**: `src/utils/codeCommand.ts`

**Find this code** (around line 67-75):
```typescript
const claudeProcess = spawn(
  claudePath,
  argsArr,
  {
    env: process.env,
    stdio: stdioConfig,
    shell: true,
  }
);
```

**Replace `env: process.env` with `env: mergedEnv`**:
```typescript
const claudeProcess = spawn(
  claudePath,
  argsArr,
  {
    env: mergedEnv,  //  Now includes both CCR and system env vars
    stdio: stdioConfig,
    shell: true,
  }
);
```

---

## <¯ PHASE 3: VERSION DETECTION

### **TASK 3.1: Install semver Package**

We need the `semver` library to compare version numbers.

#### Step 3.1.1: Install Dependencies
**What to do**: Add semver package

```bash
npm install semver
npm install --save-dev @types/semver
```

**Documentation**:
- [semver package](https://www.npmjs.com/package/semver) - Semantic version parser/comparator

---

### **TASK 3.2: Create Version Detection Utility**

#### Step 3.2.1: Create New File
**File**: `src/utils/claudeVersion.ts` (NEW FILE)

**What to do**: Create this new file with the following content:

```typescript
// Import required modules
import { execSync } from 'child_process';  // For running shell commands
import semver from 'semver';  // For version comparison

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
    // Step 1: Run 'claude --version' command
    const output = execSync('claude --version', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).trim();

    // Step 2: Extract version number using regex
    const versionMatch = output.match(/(\d+\.\d+\.\d+)/);

    if (!versionMatch) {
      console.warn('   Could not parse Claude Code version from:', output);
      return null;
    }

    const version = versionMatch[1];

    // Step 3: Determine capabilities based on version
    const supportsSettingsFile = semver.gte(version, '2.0.0');
    const supportsInlineSettings = semver.lt(version, '2.0.0');

    return {
      version,
      supportsSettingsFile,
      supportsInlineSettings,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.warn('   Failed to detect Claude Code version:', errorMessage);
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
    return 'file';
  }

  if (versionInfo.supportsSettingsFile) {
    return 'file';
  }

  if (versionInfo.supportsInlineSettings) {
    return 'inline';
  }

  return 'env-only';
}
```

**Documentation**:
- [execSync()](https://nodejs.org/api/child_process.html#child_processexecsynccommand-options) - Synchronously runs shell command
- [String.match()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/match) - Matches regular expression pattern
- [semver.gte()](https://www.npmjs.com/package/semver#ranges) - Greater than or equal comparison
- [semver.lt()](https://www.npmjs.com/package/semver#ranges) - Less than comparison

---

### **TASK 3.3: Integrate Version Detection into executeCodeCommand**

#### Step 3.3.1: Import Version Detection Functions
**File**: `src/utils/codeCommand.ts`

**Add these imports**:
```typescript
// NEW: Import version detection utilities
import {
  detectClaudeVersion,
  getSettingsPassMethod
} from './claudeVersion';
```

---

#### Step 3.3.2: Add Version Detection Logic
**File**: `src/utils/codeCommand.ts`

**Find this section** (where we create the temp settings file):
```typescript
// Step 3: Write settings to temp file and pass to Claude Code
try {
  tempSettingsPath = await writeTempSettingsFile(settingsFlag);
  args.push('--settings', tempSettingsPath);
  console.log(`=Ä Created settings file: ${tempSettingsPath}`);
} catch (error) {
  // ... error handling ...
}
```

**Replace with this adaptive version**:
```typescript
// Step 3: Detect Claude Code version and choose appropriate method
const versionInfo = detectClaudeVersion();
let settingsMethod = getSettingsPassMethod(versionInfo);

if (versionInfo) {
  console.log(`= Detected Claude Code ${versionInfo.version}`);
} else {
  console.log(`= Could not detect Claude Code version, using default: ${settingsMethod}`);
}

console.log(`=Ë Settings method: ${settingsMethod}`);

// Step 4: Pass settings using the appropriate method
switch (settingsMethod) {
  case 'file':
    // Modern approach: file-based settings (Claude Code 2.0+)
    try {
      tempSettingsPath = await writeTempSettingsFile(settingsFlag);
      args.push('--settings', tempSettingsPath);
      console.log(`=Ä Created settings file: ${tempSettingsPath}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.warn('   Failed to create temporary settings file');
      console.warn('   Error:', errorMessage);
      console.warn('   Continuing without --settings flag\n');
    }
    break;

  case 'inline':
    // Legacy approach: inline JSON (Claude Code 1.x)
    console.log('=Ý Using inline settings (legacy mode)');
    args.push('--settings', JSON.stringify(settingsFlag));
    break;

  case 'env-only':
    // Fallback: rely on environment variables only
    console.warn('   Claude Code version does not support --settings flag');
    console.warn('   Status line features will be unavailable');
    console.warn('   Only environment variables will be passed\n');
    break;
}
```

---

#### Step 3.3.3: Update Cleanup Handler
**File**: `src/utils/codeCommand.ts`

**Update the cleanup in the 'close' event handler**:

```typescript
claudeProcess.on("close", (code) => {
  // Only cleanup if we created a temp file (not for inline or env-only methods)
  if (tempSettingsPath && settingsMethod === 'file') {
    cleanupTempSettingsFile(tempSettingsPath);
  }

  decrementReferenceCount();
  closeService();
  process.exit(code || 0);
});
```

---

## <¯ PHASE 4: CONFIGURATION OPTIONS

### **TASK 4.1: Add Configuration for Settings Mode**

#### Step 4.1.1: Update config.example.json
**File**: `config.example.json`

**Find the top of the file** and add these new options:

```json
{
  "// =====================================================": "",
  "// Claude Code Compatibility Settings": "",
  "// =====================================================": "",

  "SETTINGS_MODE": "auto",
  "// How to pass settings to Claude Code": "",
  "// Options:": "",
  "//   'auto' - Automatically detect Claude version (recommended)": "",
  "//   'file' - Force file-based settings (Claude Code 2.0+)": "",
  "//   'inline' - Force inline JSON settings (Claude Code 1.x)": "",
  "//   'env-only' - Skip --settings flag entirely": "",

  "CLEANUP_TEMP_SETTINGS": true,
  "// Automatically delete temporary settings files after execution": "",
  "// Set to false for debugging (keeps temp files)": "",

  "// =====================================================": "",
  "// Existing Configuration": "",
  "// =====================================================": "",

  "PORT": 3456,
  "PROXY_URL": ""
}
```

---

#### Step 4.1.2: Read Configuration Option
**File**: `src/utils/codeCommand.ts`

**Find this code**:
```typescript
const versionInfo = detectClaudeVersion();
let settingsMethod = getSettingsPassMethod(versionInfo);
```

**Replace with**:
```typescript
// Check if user manually specified a settings mode
let settingsMethod: 'file' | 'inline' | 'env-only' | 'auto' =
  config?.SETTINGS_MODE || 'auto';

// If auto, detect version
if (settingsMethod === 'auto') {
  const versionInfo = detectClaudeVersion();
  settingsMethod = getSettingsPassMethod(versionInfo);

  if (versionInfo) {
    console.log(`= Detected Claude Code ${versionInfo.version}`);
  } else {
    console.log(`= Could not detect Claude Code version, using default: ${settingsMethod}`);
  }
} else {
  console.log(`™  Using manually configured settings mode: ${settingsMethod}`);
}

console.log(`=Ë Settings method: ${settingsMethod}`);
```

---

#### Step 4.1.3: Add Cleanup Configuration
**File**: `src/utils/codeCommand.ts`

**Update the cleanup code**:
```typescript
claudeProcess.on("close", (code) => {
  // Check if cleanup is enabled (default: true)
  const shouldCleanup = config?.CLEANUP_TEMP_SETTINGS !== false;

  if (tempSettingsPath && settingsMethod === 'file' && shouldCleanup) {
    cleanupTempSettingsFile(tempSettingsPath);
  } else if (tempSettingsPath && !shouldCleanup) {
    console.log(`=¾ Keeping temp file for debugging: ${tempSettingsPath}`);
  }

  decrementReferenceCount();
  closeService();
  process.exit(code || 0);
});
```

---

## >ê TESTING & VALIDATION

### Manual Testing Checklist

**Phase 1 Tests**:
- [ ] Build succeeds: `npm run build`
- [ ] Temp file created when running: `ccr code "test"`
- [ ] Temp file cleaned up after execution
- [ ] Status line appears (if enabled)
- [ ] No temp files accumulate: `ls /tmp/ccr-settings-*`

**Phase 2 Tests**:
- [ ] Environment variables passed correctly
- [ ] Routing works (check logs)
- [ ] User env vars override config values

**Phase 3 Tests**:
- [ ] Version detection works: Shows correct Claude version
- [ ] Auto-switches to file mode for 2.0+
- [ ] Auto-switches to inline mode for 1.x (if available)

**Phase 4 Tests**:
- [ ] `SETTINGS_MODE: "auto"` works
- [ ] `SETTINGS_MODE: "file"` forces file mode
- [ ] `SETTINGS_MODE: "inline"` forces inline mode
- [ ] `SETTINGS_MODE: "env-only"` skips --settings
- [ ] `CLEANUP_TEMP_SETTINGS: false` keeps temp files

---

## <¯ IMPLEMENTATION PRIORITY

### Critical Path (Do First)
1.  Phase 1: Core Compatibility Fix
2.  Phase 2: Enhanced Environment Variable Handling
3.  Build and basic testing

### High Priority (Do Next)
4.  Phase 3: Version Detection
5.  Phase 4: Configuration Options
6.  Comprehensive testing

---

## =æ FILE CHANGES SUMMARY

**Modified Files:**
- `src/utils/codeCommand.ts` - Main changes for temp file handling
- `config.example.json` - Add new configuration options
- `package.json` - Add semver dependency

**New Files:**
- `src/utils/claudeVersion.ts` - Version detection utility
- `devdocs/epic1_tasks_plan.md` - This implementation guide

---

## =€ BUILD & DEPLOYMENT

### Build Process
```bash
# Install dependencies
npm install

# Build the project
npm run build

# Test manually
ccr stop
ccr start
ccr code "test message"
```

### Expected Console Output (Success)
```
= Detected Claude Code 2.0.49
=Ë Settings method: file
=Ä Created settings file: /tmp/ccr-settings-1705234567890-abc123xyz.json
[Claude's response]
```

---

## =Ú LEARNING RESOURCES

- **Node.js API**: https://nodejs.org/docs/latest/api/
- **TypeScript Handbook**: https://www.typescriptlang.org/docs/
- **child_process**: https://nodejs.org/api/child_process.html
- **fs Promises API**: https://nodejs.org/api/fs.html#promises-api
- **semver**: https://www.npmjs.com/package/semver

---

## = TROUBLESHOOTING

| Issue | Solution |
|-------|----------|
| TypeScript errors | Run `npm install` to ensure all types are installed |
| "Module not found" | Check all import paths are correct |
| Temp files not cleaned | Check `CLEANUP_TEMP_SETTINGS` is `true` |
| Status line not working | Verify `StatusLine.enabled: true` in config |
| Version detection fails | Ensure Claude Code is in PATH |

---

##  COMPLETION CHECKLIST

- [ ] All imports added correctly
- [ ] `writeTempSettingsFile` function created
- [ ] `cleanupTempSettingsFile` function created
- [ ] `executeCodeCommand` modified to use temp files
- [ ] Environment variables merged correctly
- [ ] semver package installed
- [ ] `claudeVersion.ts` created
- [ ] Version detection integrated
- [ ] Configuration options added
- [ ] `config.example.json` updated
- [ ] Build succeeds without errors
- [ ] Manual testing completed
- [ ] All temp files cleaned up properly
