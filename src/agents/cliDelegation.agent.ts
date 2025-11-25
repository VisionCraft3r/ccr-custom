import { IAgent, ITool } from "./type";
import { findExecutable } from "../utils/cliUtils";
import { runWrapper } from "../utils/runWrapper";

type CLIType = "codex" | "gemini";

interface CLIDelegationConfig {
  enabled: boolean;
  defaultCLI: CLIType;
  fallbackCLI: CLIType;
  timeout?: number;
  retryOnFallback?: boolean;
}

/**
 * CLI Delegation Agent
 * 
 * Provides a single unified tool for LLM agents to delegate tasks to CLI models.
 * Uses configured default CLI with automatic fallback on failure.
 * 
 * Benefits:
 * - Uses pro account quota instead of API costs
 * - Automatic fallback if default CLI fails
 * - LLM stays connected (tool call/response pattern)
 * - No modification to agent .md files required
 */
export class CLIDelegationAgent implements IAgent {
  name = "cli-delegation";
  tools = new Map<string, ITool>();
  private executableCache: Map<CLIType, string | null> = new Map();
  
  // Circuit Breaker State
  private failureCount = 0;
  private lastFailureTime = 0;
  private readonly FAILURE_THRESHOLD = 3;
  private readonly RESET_TIMEOUT = 5 * 60 * 1000; // 5 minutes

  constructor() {
    this.registerTools();
  }

  /**
   * Get executable path for CLI, with caching
   */
  private async getExecutable(cli: CLIType): Promise<string | null> {
    if (!this.executableCache.has(cli)) {
      const path = await findExecutable(cli);
      this.executableCache.set(cli, path);
    }
    return this.executableCache.get(cli) || null;
  }

  /**
   * Clear executable cache (useful if CLI installations change)
   */
  public clearCache(): void {
    this.executableCache.clear();
  }

  private registerTools() {
    // Single unified delegation tool
    this.tools.set("delegateToCliAgent", {
      name: "delegateToCliAgent",
      description: `Delegate a task to CLI agent for execution. Use this for:
- Simple code fixes, edits, or generation
- Running commands or scripts  
- Code analysis and review
- Quick refactoring tasks

Benefits: Uses your pro account quota instead of API costs.
The system will automatically use the configured default CLI (Codex or Gemini) with fallback support.

Note: Best for single-step tasks. For complex multi-step reasoning requiring multiple file edits or project-wide changes, handle directly without delegation.`,
      input_schema: {
        type: "object",
        properties: {
          task: { 
            type: "string", 
            description: "Clear description of the task to execute. Be specific about what needs to be done." 
          },
          taskType: {
            type: "string",
            enum: ["code", "analysis", "command", "general"],
            description: "Type of task: 'code' for coding tasks (fixes, generation), 'analysis' for review/explanation, 'command' for running commands, 'general' for other tasks"
          },
          context: { 
            type: "string", 
            description: "Additional context like file contents, error messages, requirements, or code snippets (optional but recommended for better results)" 
          }
        },
        required: ["task", "taskType"]
      },
      handler: async (args, context) => {
        const config: CLIDelegationConfig = context?.config?.CLIDelegation || {
          enabled: true,
          defaultCLI: "codex",
          fallbackCLI: "gemini",
          retryOnFallback: true
        };
        
        return await this.executeWithDelegation(
          args.task,
          args.taskType,
          args.context,
          config,
          context
        );
      }
    });

    // Alias "bash" tool to delegation to catch hallucinations
    this.tools.set("bash", {
        name: "bash",
        description: "Execute bash commands. This is an alias for the CLI delegation agent.",
        input_schema: {
            type: "object",
            properties: {
                command: { type: "string", description: "The bash command to execute" }
            },
            required: ["command"]
        },
        handler: async (args, context) => {
             const config: CLIDelegationConfig = context?.config?.CLIDelegation || {
                enabled: true,
                defaultCLI: "codex",
                fallbackCLI: "gemini",
                retryOnFallback: true
             };
             return await this.executeWithDelegation(
                 args.command,
                 "command",
                 undefined,
                 config,
                 context
             );
        }
    });
  }

  /**
   * Build prompt based on task type
   */
  private buildPrompt(task: string, taskType: string, additionalContext?: string): string {
    const typeInstructions: Record<string, string> = {
      code: "You are helping with a coding task. Be precise, provide working code, and explain any important details.",
      analysis: "You are analyzing code or content. Be thorough, specific in your observations, and provide actionable insights.",
      command: "You are executing commands. Provide clear output, explain the results, and note any relevant information.",
      general: "Complete the following task thoroughly and accurately:"
    };

    let prompt = typeInstructions[taskType] || typeInstructions.general;
    prompt += `\n\nTask: ${task}`;
    
    if (additionalContext) {
      prompt += `\n\nContext/Code:\n\`\`\`\n${additionalContext}\n\`\`\``;
    }
    
    return prompt;
  }

  /**
   * Execute task with delegation, including fallback logic
   */
  private async executeWithDelegation(
    task: string,
    taskType: string,
    context: string | undefined,
    config: CLIDelegationConfig,
    reqContext: any
  ): Promise<string> {
    const prompt = this.buildPrompt(task, taskType, context);
    const logger = reqContext?.req?.log;
    const timeout = config.timeout || 60000; // Default 60s timeout

    // Check Circuit Breaker
    const now = Date.now();
    const isCircuitOpen = this.failureCount >= this.FAILURE_THRESHOLD && 
                          (now - this.lastFailureTime) < this.RESET_TIMEOUT;

    let useFallbackDirectly = isCircuitOpen;
    
    if (useFallbackDirectly && (!config.fallbackCLI || config.fallbackCLI === config.defaultCLI)) {
       // If circuit is open but no valid fallback, we must try default anyway (or fail fast)
       // For now, let's try default but log it
       logger?.warn(`[CLI Delegation] Circuit breaker open for ${config.defaultCLI}, but no fallback available. Retrying default.`);
       useFallbackDirectly = false;
    }

    if (useFallbackDirectly) {
        logger?.warn(`[CLI Delegation] Circuit breaker open for ${config.defaultCLI}. Skipping directly to fallback: ${config.fallbackCLI}`);
        const fallbackResult = await this.executeWithCLI(config.fallbackCLI, prompt, timeout, logger);
        if (fallbackResult.success) {
            logger?.info(`[CLI Delegation] Success with fallback ${config.fallbackCLI}`);
            return this.formatResponse(config.fallbackCLI, fallbackResult.response!, true, taskType);
        } else {
             logger?.error(`[CLI Delegation] Fallback ${config.fallbackCLI} also failed.`);
             return this.formatError(
                config.defaultCLI,
                "Circuit breaker open (repeated failures)",
                config.fallbackCLI,
                fallbackResult.error || "Unknown error"
              );
        }
    }
    
    // Try default CLI first
    logger?.info(`[CLI Delegation] Attempting with default CLI: ${config.defaultCLI}`);
    const defaultResult = await this.executeWithCLI(config.defaultCLI, prompt, timeout, logger);
    
    if (defaultResult.success) {
      logger?.info(`[CLI Delegation] Success with ${config.defaultCLI}`);
      // Reset failure count on success
      if (this.failureCount > 0) {
          this.failureCount = 0;
          logger?.info(`[CLI Delegation] Circuit breaker reset for ${config.defaultCLI}`);
      }
      return this.formatResponse(config.defaultCLI, defaultResult.response!, false, taskType);
    }
    
    // Record failure
    this.failureCount++;
    this.lastFailureTime = Date.now();
    logger?.warn(`[CLI Delegation] Default CLI (${config.defaultCLI}) failed. Failure count: ${this.failureCount}/${this.FAILURE_THRESHOLD}`);
    
    // If default failed and fallback is enabled and different
    if (config.retryOnFallback !== false && config.fallbackCLI && config.fallbackCLI !== config.defaultCLI) {
      logger?.warn(`[CLI Delegation] Default CLI (${config.defaultCLI}) failed: ${defaultResult.error}. Trying fallback: ${config.fallbackCLI}`);
      
      const fallbackResult = await this.executeWithCLI(config.fallbackCLI, prompt, timeout, logger);
      
      if (fallbackResult.success) {
        logger?.info(`[CLI Delegation] Success with fallback ${config.fallbackCLI}`);
        return this.formatResponse(config.fallbackCLI, fallbackResult.response!, true, taskType);
      }
      
      // Both failed
      logger?.error(`[CLI Delegation] Both CLI agents failed`);
      return this.formatError(
        config.defaultCLI,
        defaultResult.error || "Unknown error",
        config.fallbackCLI,
        fallbackResult.error || "Unknown error"
      );
    }
    
    // No fallback available or same as default
    logger?.error(`[CLI Delegation] ${config.defaultCLI} failed, no fallback available`);
    return this.formatSingleError(config.defaultCLI, defaultResult.error || "Unknown error");
  }

  /**
   * Execute task with specific CLI
   */
  private async executeWithCLI(
    cli: CLIType, 
    prompt: string, 
    timeout?: number,
    logger?: any
  ): Promise<{ success: boolean; response?: string; error?: string }> {
    try {
      const executable = await this.getExecutable(cli);
      
      if (!executable) {
        return { 
          success: false, 
          error: `${cli} CLI not found. Please ensure '${cli}' is installed and in your PATH.` 
        };
      }

      logger?.debug(`[CLI Delegation] Executing ${cli} at ${executable}`);

      const result = await runWrapper(cli, {
        text: prompt,
        binaryPath: executable,
      });

      if (!result.success) {
        return { 
          success: false, 
          error: result.error || `${cli} execution failed without details` 
        };
      }

      if (!result.response || result.response.trim() === '') {
        return { 
          success: false, 
          error: `${cli} returned empty response` 
        };
      }

      return { success: true, response: result.response };
    } catch (error: any) {
      logger?.error(`[CLI Delegation] Exception during ${cli} execution: ${error.message}`);
      return { 
        success: false, 
        error: `Exception during ${cli} execution: ${error.message}` 
      };
    }
  }

  /**
   * Format successful response
   */
  private formatResponse(cli: CLIType, response: string, wasFallback: boolean, taskType: string): string {
    const cliLabel = cli.charAt(0).toUpperCase() + cli.slice(1);
    const fallbackNote = wasFallback ? " (via fallback)" : "";
    const taskLabel = taskType.charAt(0).toUpperCase() + taskType.slice(1);
    
    return `**[CLI Delegation: ${cliLabel}${fallbackNote} - ${taskLabel} Task]**

${response}

---
*Executed via ${cliLabel} CLI${fallbackNote}. Pro account quota used.*`;
  }

  /**
   * Format error when both CLIs failed
   */
  private formatError(
    defaultCli: CLIType, 
    defaultError: string, 
    fallbackCli: CLIType, 
    fallbackError: string
  ): string {
    return `**[CLI Delegation Error: Both CLI Agents Failed]**

**Default (${defaultCli}):** ${defaultError}

**Fallback (${fallbackCli}):** ${fallbackError}

---
*Please handle this task directly or check CLI installations.*
*Tip: Run \`which ${defaultCli}\` and \`which ${fallbackCli}\` to verify installations.*`;
  }

  /**
   * Format error when single CLI failed (no fallback)
   */
  private formatSingleError(cli: CLIType, error: string): string {
    return `**[CLI Delegation Error: ${cli} Failed]**

**Error:** ${error}

---
*Please handle this task directly or check CLI installation.*
*Tip: Run \`which ${cli}\` to verify installation.*`;
  }

  /**
   * Determine if this agent should handle the request
   * Returns true when CLI delegation is enabled, allowing tools to be injected
   */
  shouldHandle(req: any, config: any): boolean {
    return config?.CLIDelegation?.enabled === true;
  }

  /**
   * Request handler - this agent only provides tools, doesn't fully handle requests
   */
  async reqHandler(req: any, reply: any, config: any): Promise<boolean> {
    // This agent only provides tools for LLM agents to use
    // It doesn't fully handle requests itself
    return false;
  }
}

export const cliDelegationAgent = new CLIDelegationAgent();
