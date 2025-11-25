import { IAgent, ITool } from "./type";
import { findExecutable, formatMessagesToText } from "../utils/cliUtils";
import { runWrapper } from "../utils/runWrapper";

export class GeminiAgent implements IAgent {
  name = "gemini";
  tools = new Map<string, ITool>();
  private executablePath: string | null = null;

  async checkExecutable() {
    if (!this.executablePath) {
      this.executablePath = await findExecutable("gemini");
    }
    return this.executablePath;
  }

  shouldHandle(req: any, config: any): boolean {
    // Only handle if model name explicitly matches
    return req.body.model === "cli-gemini";
  }

  async reqHandler(req: any, reply: any, config: any): Promise<boolean> {
    const executable = await this.checkExecutable();
    if (!executable) {
      throw new Error(
        "Gemini CLI not found. Please ensure 'gemini' is in your PATH."
      );
    }

    const textInput = formatMessagesToText(req.body.messages, req.body.system);

    const wrapperResult = await runWrapper("gemini", {
      text: textInput,
      binaryPath: executable,
    });

    if (!wrapperResult.success || !wrapperResult.response) {
      throw new Error(
        wrapperResult.error ||
          "Gemini wrapper failed without providing a response"
      );
    }

    // Construct Anthropic-compatible response
    const response = {
      id: `msg_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: "cli-gemini",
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
        output_tokens: 0, // We don't get this from CLI easily
      },
    };

    // Send response directly
    reply.send(response);

    return true; // Fully handled
  }
}

export const geminiAgent = new GeminiAgent();

