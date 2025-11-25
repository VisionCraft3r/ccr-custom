import path from "path";
import { spawn } from "child_process";
import { existsSync } from "fs";

export interface WrapperResult {
  success: boolean;
  response?: string;
  error?: string;
  stderr?: string;
  stdout?: string;
}

const resolveWrappersDir = () => {
  if (process.env.CCR_WRAPPERS_DIR) {
    return process.env.CCR_WRAPPERS_DIR;
  }
  // When running from dist/cli.js, __dirname is dist, and wrappers are in dist/wrappers
  return path.join(__dirname, "wrappers");
};

const getWrapperPath = (name: string) => {
  const wrappersDir = resolveWrappersDir();
  const filePath = path.join(wrappersDir, `${name}.js`);
  if (!existsSync(filePath)) {
    throw new Error(
      `Wrapper script "${name}" not found at ${filePath}. Please run "npm run build" to compile wrappers.`
    );
  }
  return filePath;
};

export const runWrapper = async <TInput extends Record<string, unknown>>(
  name: string,
  payload: TInput,
  timeout?: number
): Promise<WrapperResult> => {
  const wrapperPath = getWrapperPath(name);

  return await new Promise<WrapperResult>((resolve, reject) => {
    const child = spawn(process.execPath, [wrapperPath], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let timer: NodeJS.Timeout | null = null;

    if (timeout) {
      timer = setTimeout(() => {
        child.kill();
        reject(new Error(`Wrapper "${name}" timed out after ${timeout}ms`));
      }, timeout);
    }

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      if (timer) clearTimeout(timer);
      reject(error);
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();

    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (!stdout.trim()) {
        if (code === 0) {
          resolve({ success: true });
          return;
        }
        reject(
          new Error(
            `Wrapper "${name}" exited with code ${code}. stderr: ${stderr}`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as WrapperResult;
        resolve(parsed);
      } catch (error) {
        reject(
          new Error(
            `Failed to parse wrapper output for "${name}": ${
              (error as Error).message
            }`
          )
        );
      }
    });
  });
};


