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
    return ["exec", "--json"];
  }
  // If args are provided, check if --json is already included
  if (!payloadArgs.includes("--json")) {
    return [...payloadArgs, "--json"];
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

    // Parse JSONL output to extract agent message
    let agentMessage = "";
    const lines = stdout.trim().split("\n").filter(line => line.trim());
    
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        // Look for item.completed events with agent_message type
        // Keep the last one in case there are multiple messages
        if (event.type === "item.completed" && event.item?.type === "agent_message") {
          agentMessage = event.item.text || "";
        }
        // Also check turn.completed for final message if available
        if (event.type === "turn.completed" && event.message) {
          agentMessage = event.message;
        }
      } catch (e) {
        // Skip non-JSON lines (shouldn't happen with --json, but handle gracefully)
        continue;
      }
    }

    // Fallback to raw stdout if no agent message found (for backwards compatibility)
    if (!agentMessage && stdout.trim()) {
      agentMessage = stdout.trim();
    }

    sendOutput({
      success: true,
      response: agentMessage,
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


