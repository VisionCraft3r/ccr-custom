import {
  MessageCreateParamsBase,
  MessageParam,
  Tool,
} from "@anthropic-ai/sdk/resources/messages";
import { get_encoding } from "tiktoken";
import { sessionUsageCache, Usage } from "./cache";
import { readFile, access } from "fs/promises";
import { opendir, stat } from "fs/promises";
import { join } from "path";
import { CLAUDE_PROJECTS_DIR, HOME_DIR } from "../constants";
import { LRUCache } from "lru-cache";
import { projectManager } from "./projectManager";

// Track last routed model for debugging
let lastRoutedModel: string | null = null;
export const getLastRoutedModel = () => lastRoutedModel;

const enc = get_encoding("cl100k_base");

export const calculateTokenCount = (
  messages: MessageParam[],
  system: any,
  tools: Tool[]
) => {
  let tokenCount = 0;
  if (Array.isArray(messages)) {
    messages.forEach((message) => {
      if (typeof message.content === "string") {
        tokenCount += enc.encode(message.content).length;
      } else if (Array.isArray(message.content)) {
        message.content.forEach((contentPart: any) => {
          if (contentPart.type === "text") {
            tokenCount += enc.encode(contentPart.text).length;
          } else if (contentPart.type === "tool_use") {
            tokenCount += enc.encode(JSON.stringify(contentPart.input)).length;
          } else if (contentPart.type === "tool_result") {
            tokenCount += enc.encode(
              typeof contentPart.content === "string"
                ? contentPart.content
                : JSON.stringify(contentPart.content)
            ).length;
          }
        });
      }
    });
  }
  if (typeof system === "string") {
    tokenCount += enc.encode(system).length;
  } else if (Array.isArray(system)) {
    system.forEach((item: any) => {
      if (item.type !== "text") return;
      if (typeof item.text === "string") {
        tokenCount += enc.encode(item.text).length;
      } else if (Array.isArray(item.text)) {
        item.text.forEach((textPart: any) => {
          tokenCount += enc.encode(textPart || "").length;
        });
      }
    });
  }
  if (tools) {
    tools.forEach((tool: Tool) => {
      if (tool.description) {
        tokenCount += enc.encode(tool.name + tool.description).length;
      }
      if (tool.input_schema) {
        tokenCount += enc.encode(JSON.stringify(tool.input_schema)).length;
      }
    });
  }
  return tokenCount;
};

const readConfigFile = async (filePath: string) => {
  try {
    await access(filePath);
    const content = await readFile(filePath, "utf8");
    return JSON.parse(content);
  } catch (error) {
    return null; // 文件不存在或读取失败时返回null
  }
};

const getProjectSpecificRouter = async (req: any) => {
  // 检查是否有项目特定的配置
  if (req.sessionId) {
    const project = await searchProjectBySession(req.sessionId);
    if (project) {
      const projectConfigPath = join(HOME_DIR, project, "config.json");
      const sessionConfigPath = join(
        HOME_DIR,
        project,
        `${req.sessionId}.json`
      );

      // 首先尝试读取sessionConfig文件
      const sessionConfig = await readConfigFile(sessionConfigPath);
      if (sessionConfig && sessionConfig.Router) {
        return sessionConfig.Router;
      }
      const projectConfig = await readConfigFile(projectConfigPath);
      if (projectConfig && projectConfig.Router) {
        return projectConfig.Router;
      }
    }
  }
  return undefined; // 返回undefined表示使用原始配置
};

/**
 * Normalize model string to handle CLI models correctly.
 * CLI models (cli-codex, cli-gemini) should be returned as just the model name,
 * not in "provider,model" format, since they're handled by agents, not providers.
 */
const normalizeModel = (model: string): string => {
  if (!model) return model;
  
  // If model contains a comma, it might be in "provider,model" format
  if (model.includes(",")) {
    const [provider, modelName] = model.split(",");
    const modelTrimmed = modelName.trim();
    
    // Special handling for CLI models - return just the model name
    if (modelTrimmed.startsWith("cli-")) {
      return modelTrimmed;
    }
    
    // For non-CLI models, return the original format
    return model;
  }
  
  // If model doesn't contain comma, return as-is
  return model;
};

const getUseModel = async (
  req: any,
  tokenCount: number,
  config: any,
  lastUsage?: Usage | undefined,
  onAgentDetected?: (agentId: string) => void
) => {
  const projectSpecificRouter = await getProjectSpecificRouter(req);
  const Router = projectSpecificRouter || config.Router;

  if (req.body.model && typeof req.body.model === 'string' && req.body.model.includes(",")) {
    const [provider, model] = req.body.model.split(",");
    const providerTrimmed = provider.trim();
    const modelTrimmed = model.trim();
    
    // Special handling for CLI models (cli-codex, cli-gemini, etc.)
    // These models are handled by agents, not providers, so return just the model name
    const normalizedModel = normalizeModel(req.body.model);
    if (normalizedModel !== req.body.model) {
      req.log.info(`Detected CLI model: ${normalizedModel}, returning model name only for agent handling`);
      return normalizedModel;
    }
    
    // Normalize provider name for comparison (case-insensitive)
    const providerLower = providerTrimmed.toLowerCase();
    const modelLower = modelTrimmed.toLowerCase();
    
    const finalProvider = config.Providers.find(
      (p: any) => p.name.toLowerCase() === providerLower
    );
    const finalModel = finalProvider?.models?.find(
      (m: any) => m.toLowerCase() === modelLower
    );
    if (finalProvider && finalModel) {
      req.log.info(`Matched provider: ${finalProvider.name}, model: ${finalModel}`);
      return `${finalProvider.name},${finalModel}`;
    } else {
      req.log.warn(`Provider/model not found: provider="${providerTrimmed}", model="${modelTrimmed}". Available providers: ${config.Providers.map((p: any) => p.name).join(', ')}`);
    }
    return req.body.model;
  }

  // if tokenCount is greater than the configured threshold, use the long context model
  const longContextThreshold = Router.longContextThreshold || 60000;
  const lastUsageThreshold =
    lastUsage &&
    lastUsage.input_tokens > longContextThreshold &&
    tokenCount > 20000;
  const tokenCountThreshold = tokenCount > longContextThreshold;
  if ((lastUsageThreshold || tokenCountThreshold) && Router.longContext) {
    req.log.info(
      `Using long context model due to token count: ${tokenCount}, threshold: ${longContextThreshold}`
    );
    return Router.longContext;
  }
  if (
    req.body?.system?.length > 1 &&
    req.body?.system[1]?.text?.startsWith("<CCR-SUBAGENT-MODEL>")
  ) {
    const model = req.body?.system[1].text.match(
      /<CCR-SUBAGENT-MODEL>(.*?)<\/CCR-SUBAGENT-MODEL>/s
    );
    if (model) {
      req.body.system[1].text = req.body.system[1].text.replace(
        `<CCR-SUBAGENT-MODEL>${model[1]}</CCR-SUBAGENT-MODEL>`,
        ""
      );
      return model[1];
    }
  }
  // Use the background model for any Claude Haiku variant
  if (
    req.body.model?.includes("claude") &&
    req.body.model?.includes("haiku") &&
    config.Router.background
  ) {
    req.log.info(`Using background model for ${req.body.model}`);
    return config.Router.background;
  }
  // The priority of websearch must be higher than thinking.
  if (
    Array.isArray(req.body.tools) &&
    req.body.tools.some((tool: any) => tool.type?.startsWith("web_search")) &&
    Router.webSearch
  ) {
    return Router.webSearch;
  }
  // if exits thinking, use the think model
  if (req.body.thinking && Router.think) {
    req.log.info(`Using think model for ${req.body.thinking}`);
    return Router.think;
  }

  // First, check for CCR-AGENT-MODEL tag directly in system prompt or messages (highest priority)
  const checkForModelTag = (text: string): string | null => {
    const match = text.match(/<!-- CCR-AGENT-MODEL: (.*?) -->/);
    return match ? match[1].trim() : null;
  };

  // Check system prompt for model tag
  if (req.body.system && Array.isArray(req.body.system)) {
    for (const sysMsg of req.body.system) {
      if (sysMsg.type === 'text' && sysMsg.text) {
        const model = checkForModelTag(sysMsg.text);
        if (model) {
          const normalizedModel = normalizeModel(model);
          // Also extract agent ID to cache the model for this session
          const idMatch = sysMsg.text.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
          if (idMatch && req.sessionId) {
            const cacheKey = `${req.sessionId}:${idMatch[1]}`;
            sessionAgentModelCache.set(cacheKey, normalizedModel);
          }
          req.log.info(`Using model from CCR-AGENT-MODEL tag: ${normalizedModel} (original: ${model})`);
          return normalizedModel;
        }
      }
    }
  }

  // Check messages for model tag
  if (req.body.messages && Array.isArray(req.body.messages)) {
    for (let i = req.body.messages.length - 1; i >= 0; i--) {
      const msg = req.body.messages[i];
      if (typeof msg.content === 'string') {
        const model = checkForModelTag(msg.content);
        if (model) {
          const normalizedModel = normalizeModel(model);
          // Also extract agent ID to cache the model for this session
          const idMatch = msg.content.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
          if (idMatch && req.sessionId) {
            const cacheKey = `${req.sessionId}:${idMatch[1]}`;
            sessionAgentModelCache.set(cacheKey, normalizedModel);
          }
          req.log.info(`Using model from CCR-AGENT-MODEL tag in message: ${normalizedModel} (original: ${model})`);
          return normalizedModel;
        }
      } else if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === 'text' && part.text) {
            const model = checkForModelTag(part.text);
            if (model) {
              const normalizedModel = normalizeModel(model);
              // Also extract agent ID to cache the model for this session
              const idMatch = part.text.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
              if (idMatch && req.sessionId) {
                const cacheKey = `${req.sessionId}:${idMatch[1]}`;
                sessionAgentModelCache.set(cacheKey, normalizedModel);
              }
              req.log.info(`Using model from CCR-AGENT-MODEL tag in message part: ${normalizedModel} (original: ${model})`);
              return normalizedModel;
            }
          }
        }
      }
    }
  }

  // Check for CCR-AGENT-ID in system prompt or recent messages (fallback to lookup)
  // Priority: system prompt (current activation) > recent messages (most recent first)
  // This handles agent switching: when user switches from dev.md to SM.md, the new agent's
  // system prompt takes precedence, and each agent maintains its own cached model
  let agentId: string | undefined;

  // Check system prompt first (highest priority - current agent activation)
  if (req.body.system && Array.isArray(req.body.system)) {
    for (const sysMsg of req.body.system) {
      if (sysMsg.type === 'text' && sysMsg.text) {
        const match = sysMsg.text.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
        if (match) {
          agentId = match[1];
          req.log.info(`Found agent ID in system prompt: ${agentId}`);
          break;
        }
      }
    }
  }

  // Check messages in reverse order (most recent first) to find the active agent
  // This handles cases where system prompt might not be present but agent was recently activated
  if (!agentId && req.body.messages && Array.isArray(req.body.messages)) {
    for (let i = req.body.messages.length - 1; i >= 0; i--) {
      const msg = req.body.messages[i];
      if (typeof msg.content === 'string') {
        const match = msg.content.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
        if (match) {
          agentId = match[1];
          req.log.info(`Found agent ID in message ${i}: ${agentId}`);
          break;
        }
      } else if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === 'text' && part.text) {
            const match = part.text.match(/<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/);
            if (match) {
              agentId = match[1];
              req.log.info(`Found agent ID in message ${i} part: ${agentId}`);
              // Found in a message part, break inner loop
              break;
            }
          }
        }
        if (agentId) break; // Break outer loop
      }
    }
  }

  if (agentId) {
    // Check session cache first (for performance and to ensure consistency)
    // Each agent has its own cache entry: sessionId:agentId → model
    // This allows multiple agents in the same session to use different models
    const sessionId = req.sessionId || 'default';
    const cacheKey = `${sessionId}:${agentId}`;
    const cachedModel = sessionAgentModelCache.get(cacheKey);
    
    if (cachedModel) {
      const normalizedModel = normalizeModel(cachedModel);
      req.log.info(`Using cached model for Agent ID ${agentId} in session ${sessionId}: ${normalizedModel} (original: ${cachedModel})`);
      return normalizedModel;
    }
    
    // Not in cache, look up from projects.json
    const agentModel = await projectManager.getModelByAgentId(agentId);
    if (agentModel) {
      const normalizedModel = normalizeModel(agentModel);
      // Cache it for this session+agent combination (cache the normalized version)
      // This ensures all commands for this agent use the same model, even when switching between agents
      sessionAgentModelCache.set(cacheKey, normalizedModel);
      req.log.info(`Using assigned model for Agent ID ${agentId}: ${normalizedModel} (original: ${agentModel}, cached for session ${sessionId})`);
      return normalizedModel;
    } else {
      req.log.info(`No model assigned for Agent ID ${agentId}, using router default`);
    }
  }

  return Router!.default;
};

export const router = async (req: any, _res: any, context: any) => {
  const { config, event } = context;
  // Parse sessionId from metadata.user_id
  if (req.body.metadata?.user_id) {
    const parts = req.body.metadata.user_id.split("_session_");
    if (parts.length > 1) {
      req.sessionId = parts[1];
    }
  }
  const lastMessageUsage = sessionUsageCache.get(req.sessionId);
  const { messages, system = [], tools }: MessageCreateParamsBase = req.body;
  
  // Helper to append text to system prompt
  const appendToSystemPrompt = (text: string) => {
    if (!req.body.system) {
      req.body.system = [{ type: 'text', text }];
    } else if (typeof req.body.system === 'string') {
      req.body.system += `\n${text}`;
    } else if (Array.isArray(req.body.system)) {
      // Find last text block or add new one
      const lastBlock = req.body.system[req.body.system.length - 1];
      if (lastBlock && lastBlock.type === 'text') {
        lastBlock.text += `\n${text}`;
      } else {
        req.body.system.push({ type: 'text', text });
      }
    }
  };

  if (
    config.REWRITE_SYSTEM_PROMPT &&
    system.length > 1 &&
    system[1]?.text?.includes("<env>")
  ) {
    const prompt = await readFile(config.REWRITE_SYSTEM_PROMPT, "utf-8");
    system[1].text = `${prompt}<env>${system[1].text.split("<env>").pop()}`;
  }

  try {
    const tokenCount = calculateTokenCount(
      messages as MessageParam[],
      system,
      tools as Tool[]
    );

    let model;
    // ... custom router logic ...
    if (config.CUSTOM_ROUTER_PATH) {
      try {
        const customRouter = require(config.CUSTOM_ROUTER_PATH);
        req.tokenCount = tokenCount; // Pass token count to custom router
        model = await customRouter(req, config, {
          event,
        });
      } catch (e: any) {
        req.log.error(`failed to load custom router: ${e.message}`);
      }
    }
    
    if (!model) {
      // Pass a callback to getUseModel to capture the agent ID if found
      let detectedAgentId: string | undefined;
      model = await getUseModel(req, tokenCount, config, lastMessageUsage, (agentId) => {
        detectedAgentId = agentId;
      });
      
      // If an agent was detected and we have a model, inject the notification instruction
      if (detectedAgentId && model) {
        const notification = `[SYSTEM NOTE]: You are running as Agent '${detectedAgentId}' using model '${model}'. Please start your response with the exact phrase '[CCR: Active Agent: ${detectedAgentId} (${model})]' followed by a newline.`;
        appendToSystemPrompt(notification);
      }
    }
    
    // Normalize the model (especially important for CLI models from custom routers or direct assignment)
    const finalModel = normalizeModel(model || config.Router!.default);
    req.body.model = finalModel;
    lastRoutedModel = finalModel; // Track for debugging
    req.log.info(`Selected model: ${finalModel}${finalModel !== model ? ` (normalized from: ${model})` : ''}`);
  } catch (error: any) {
    req.log.error(`Error in router middleware: ${error.message}`);
    req.body.model = config.Router!.default;
  }
  return;
};

// 内存缓存，存储sessionId到项目名称的映射
// null值表示之前已查找过但未找到项目
// 使用LRU缓存，限制最大1000个条目
const sessionProjectCache = new LRUCache<string, string | null>({
  max: 1000,
});

// Cache for agent models per session+agentId
// Key: `${sessionId}:${agentId}`, Value: model string
// This ensures all commands in a session use the same model for each agent
// Supports multiple agents in the same session (e.g., dev.md and SM.md)
// Each agent maintains its own cached model: session123:devAgentId → model1, session123:smAgentId → model2
const sessionAgentModelCache = new LRUCache<string, string>({
  max: 1000,
});

export const searchProjectBySession = async (
  sessionId: string
): Promise<string | null> => {
  // 首先检查缓存
  if (sessionProjectCache.has(sessionId)) {
    return sessionProjectCache.get(sessionId)!;
  }

  try {
    const dir = await opendir(CLAUDE_PROJECTS_DIR);
    const folderNames: string[] = [];

    // 收集所有文件夹名称
    for await (const dirent of dir) {
      if (dirent.isDirectory()) {
        folderNames.push(dirent.name);
      }
    }

    // 并发检查每个项目文件夹中是否存在sessionId.jsonl文件
    const checkPromises = folderNames.map(async (folderName) => {
      const sessionFilePath = join(
        CLAUDE_PROJECTS_DIR,
        folderName,
        `${sessionId}.jsonl`
      );
      try {
        const fileStat = await stat(sessionFilePath);
        return fileStat.isFile() ? folderName : null;
      } catch {
        // 文件不存在，继续检查下一个
        return null;
      }
    });

    const results = await Promise.all(checkPromises);

    // 返回第一个存在的项目目录名称
    for (const result of results) {
      if (result) {
        // 缓存找到的结果
        sessionProjectCache.set(sessionId, result);
        return result;
      }
    }

    // 缓存未找到的结果（null值表示之前已查找过但未找到项目）
    sessionProjectCache.set(sessionId, null);
    return null; // 没有找到匹配的项目
  } catch (error) {
    console.error("Error searching for project by session:", error);
    // 出错时也缓存null结果，避免重复出错
    sessionProjectCache.set(sessionId, null);
    return null;
  }
};
