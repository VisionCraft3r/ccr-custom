#!/usr/bin/env node

import { spawn } from "child_process";

interface GeminiWrapperInput {
  text: string;
  binaryPath?: string;
  args?: string[];
  env?: Record<string, string>;
}

interface GeminiWrapperOutput {
  success: boolean;
  response?: string;
  error?: string;
  stderr?: string;
  stdout?: string;
}

const readStdin = async (): Promise<string> => {
  return await new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
};

const sendOutput = (output: GeminiWrapperOutput) => {
  process.stdout.write(JSON.stringify(output));
};

const resolveArgs = (payloadArgs?: string[]) => {
  const defaults = ["-o", "json"];
  if (!payloadArgs || payloadArgs.length === 0) {
    return defaults;
  }
  return payloadArgs;
};

const runGemini = async () => {
  const rawInput = await readStdin();
  let payload: GeminiWrapperInput;
  try {
    payload = JSON.parse(rawInput || "{}");
  } catch (error) {
    sendOutput({
      success: false,
      error: `Invalid JSON payload: ${(error as Error).message}`,
    });
    process.exit(1);
    return;
  }

  if (!payload.text) {
    sendOutput({
      success: false,
      error: "Missing text content to send to Gemini CLI",
    });
    process.exit(1);
    return;
  }

  const binary = payload.binaryPath || "gemini";
  const args = resolveArgs(payload.args);

  const child = spawn(binary, args, {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      ...(payload.env || {}),
    },
  });

  let stdout = "";
  let stderr = "";

  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });

  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  child.on("error", (error) => {
    sendOutput({
      success: false,
      error: error.message,
      stderr,
    });
  });

  child.stdin.write(payload.text);
  child.stdin.end();

  child.on("close", (code) => {
    if (code !== 0) {
      sendOutput({
        success: false,
        error: `Gemini CLI exited with code ${code}`,
        stderr,
        stdout,
      });
      return;
    }

    let responseContent = stdout.trim();
    try {
      const parsed = JSON.parse(stdout);
      if (parsed?.response) {
        let inner = parsed.response as string;
        if (inner.startsWith("```json")) {
          inner = inner.replace(/^```json\s*/, "").replace(/\s*```$/, "");
          try {
            const asJson = JSON.parse(inner);
            responseContent = asJson.message || inner;
          } catch {
            responseContent = inner;
          }
        } else {
          responseContent = inner;
        }
      }
    } catch {
      // ignore parsing errors, fallback to raw stdout
    }

    sendOutput({
      success: true,
      response: responseContent,
      stderr,
      stdout,
    });
  });
};

runGemini().catch((error) => {
  sendOutput({
    success: false,
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});


