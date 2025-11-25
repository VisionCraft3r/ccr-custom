#!/usr/bin/env node

import { spawn } from "child_process";

interface CodexWrapperInput {
  text: string;
  binaryPath?: string;
  args?: string[];
  env?: Record<string, string>;
}

interface CodexWrapperOutput {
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

const sendOutput = (output: CodexWrapperOutput) => {
  process.stdout.write(JSON.stringify(output));
};

const resolveArgs = (payloadArgs?: string[]) => {
  if (!payloadArgs || payloadArgs.length === 0) {
    return ["exec"];
  }
  return payloadArgs;
};

const runCodex = async () => {
  const rawInput = await readStdin();
  let payload: CodexWrapperInput;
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
      error: "Missing text content to send to Codex CLI",
    });
    process.exit(1);
    return;
  }

  const binary = payload.binaryPath || "codex";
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
        error: `Codex CLI exited with code ${code}`,
        stderr,
        stdout,
      });
      return;
    }

    sendOutput({
      success: true,
      response: stdout.trim(),
      stderr,
      stdout,
    });
  });
};

runCodex().catch((error) => {
  sendOutput({
    success: false,
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});


