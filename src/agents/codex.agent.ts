import { IAgent, ITool } from "./type";
import { findExecutable, formatMessagesToText } from "../utils/cliUtils";
import { runWrapper } from "../utils/runWrapper";

export class CodexAgent implements IAgent {
  name = "codex";
  tools = new Map<string, ITool>();
  private executablePath: string | null = null;

  async checkExecutable() {
    if (!this.executablePath) {
      this.executablePath = await findExecutable("codex");
    }
    return this.executablePath;
  }

  shouldHandle(req: any, config: any): boolean {
    return req.body.model === "cli-codex";
  }

  async reqHandler(req: any, reply: any, config: any): Promise<boolean> {
    const executable = await this.checkExecutable();
    if (!executable) {
      throw new Error(
        "Codex CLI not found. Please ensure 'codex' is in your PATH."
      );
    }

    const textInput = formatMessagesToText(req.body.messages, req.body.system);

    const wrapperResult = await runWrapper("codex", {
      text: textInput,
      binaryPath: executable,
    });

    if (!wrapperResult.success || !wrapperResult.response) {
      throw new Error(
        wrapperResult.error ||
          "Codex wrapper failed without providing a response"
      );
    }

    // Construct Anthropic-compatible response
    const response = {
      id: `msg_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: "cli-codex",
      content: [
        {
          type: "text",
          text: wrapperResult.response,
        },
      ],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: {
        input_tokens: req.tokenCount || 0,
        output_tokens: 0,
      },
    };

    reply.send(response);

    return true;
  }
}

export const codexAgent = new CodexAgent();

