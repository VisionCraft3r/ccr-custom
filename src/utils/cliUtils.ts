import { exec } from "child_process";
import { promisify } from "util";
import { promises as fsPromises, constants as fsConstants } from "fs";
import path from "path";
import { homedir } from "os";
import { MessageParam } from "@anthropic-ai/sdk/resources/messages";

const execAsync = promisify(exec);
const { access, readdir } = fsPromises;

export const findExecutable = async (name: string): Promise<string | null> => {
  // First try relying on PATH via `which`
  try {
    const { stdout } = await execAsync(`which ${name}`);
    return stdout.trim();
  } catch (error) {
    // ignore
  }

  const candidateDirs = new Set<string>();
  const systemPath = process.env.PATH || "";
  systemPath
    .split(path.delimiter)
    .filter(Boolean)
    .forEach((dir) => candidateDirs.add(dir));

  [
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
    "/opt/homebrew/bin",
    "/opt/homebrew/sbin",
  ].forEach((dir) => candidateDirs.add(dir));

  // Include nvm-managed Node binaries from default location or env override
  const baseNvmDir =
    process.env.NVM_DIR || path.join(homedir(), ".nvm");
  const nvmDir = path.join(baseNvmDir, "versions", "node");
  try {
    const entries = await readdir(nvmDir, { withFileTypes: true });
    entries
      .filter((entry) => entry.isDirectory())
      .forEach((entry) => {
        candidateDirs.add(path.join(nvmDir, entry.name, "bin"));
      });
  } catch {
    // ignore if nvm not present
  }

  for (const dir of candidateDirs) {
    const candidatePath = path.join(dir, name);
    try {
      await access(candidatePath, fsConstants.X_OK);
      return candidatePath;
    } catch {
      continue;
    }
  }

  return null;
};

export const formatMessagesToText = (
  messages: MessageParam[],
  system: any
): string => {
  let text = "";

  // Add system prompt if present
  if (system) {
    if (typeof system === "string") {
      text += `System: ${system}\n\n`;
    } else if (Array.isArray(system)) {
      text += `System: ${system
        .map((s: any) => s.text || "")
        .join("\n")}\n\n`;
    }
  }

  // Add messages
  if (Array.isArray(messages)) {
    messages.forEach((msg) => {
      const role = msg.role === "user" ? "User" : "Assistant";
      let content = "";

      if (typeof msg.content === "string") {
        content = msg.content;
      } else if (Array.isArray(msg.content)) {
        content = msg.content
          .map((part: any) => {
            if (part.type === "text") {
              return part.text;
            } else if (part.type === "tool_use") {
              return `[Tool Use: ${part.name} ${JSON.stringify(part.input)}]`;
            } else if (part.type === "tool_result") {
              return `[Tool Result: ${part.content}]`;
            }
            return "";
          })
          .join("\n");
      }

      text += `${role}: ${content}\n\n`;
    });
  }

  return text.trim();
};

