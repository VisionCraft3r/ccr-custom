import Server from "@musistudio/llms";
import { readConfigFile, writeConfigFile, backupConfigFile } from "./utils";
import { checkForUpdates, performUpdate } from "./utils";
import { join } from "path";
import fastifyStatic from "@fastify/static";
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from "fs";
import { homedir } from "os";
import {calculateTokenCount, getLastRoutedModel} from "./utils/router";
import { projectManager } from "./utils/projectManager";
import { findExecutable } from "./utils/cliUtils";

export const createServer = (config: any): Server => {
  const server = new Server(config);

  server.app.post("/v1/messages/count_tokens", async (req, reply) => {
    const {messages, tools, system} = req.body;
    const tokenCount = calculateTokenCount(messages, system, tools);
    return { "input_tokens": tokenCount }
  });

  // Add endpoint to read config.json with access control
  server.app.get("/api/config", async (req, reply) => {
    return await readConfigFile();
  });

  server.app.get("/api/transformers", async () => {
    const transformers =
      server.app._server!.transformerService.getAllTransformers();
    const transformerList = Array.from(transformers.entries()).map(
      ([name, transformer]: any) => ({
        name,
        endpoint: transformer.endPoint || null,
      })
    );
    return { transformers: transformerList };
  });

  // Add endpoint to save config.json with access control
  server.app.post("/api/config", async (req, reply) => {
    const newConfig = req.body;

    // Backup existing config file if it exists
    const backupPath = await backupConfigFile();
    if (backupPath) {
      console.log(`Backed up existing configuration file to ${backupPath}`);
    }

    await writeConfigFile(newConfig);
    return { success: true, message: "Config saved successfully" };
  });

  // Add endpoint to restart the service with access control
  server.app.post("/api/restart", async (req, reply) => {
    reply.send({ success: true, message: "Service restart initiated" });

    // Restart the service after a short delay to allow response to be sent
    setTimeout(() => {
      const { spawn } = require("child_process");
      spawn(process.execPath, [process.argv[1], "restart"], {
        detached: true,
        stdio: "ignore",
      });
    }, 1000);
  });

  // Register static file serving with caching
  server.app.register(fastifyStatic, {
    root: join(__dirname, "..", "dist"),
    prefix: "/ui/",
    maxAge: "1h",
  });

  // Redirect /ui to /ui/ for proper static file serving
  server.app.get("/ui", async (_, reply) => {
    return reply.redirect("/ui/");
  });

  // 版本检查端点
  server.app.get("/api/update/check", async (req, reply) => {
    try {
      // 获取当前版本
      const currentVersion = require("../package.json").version;
      const { hasUpdate, latestVersion, changelog } = await checkForUpdates(currentVersion);

      return {
        hasUpdate,
        latestVersion: hasUpdate ? latestVersion : undefined,
        changelog: hasUpdate ? changelog : undefined
      };
    } catch (error) {
      console.error("Failed to check for updates:", error);
      reply.status(500).send({ error: "Failed to check for updates" });
    }
  });

  // 执行更新端点
  server.app.post("/api/update/perform", async (req, reply) => {
    try {
      // 只允许完全访问权限的用户执行更新
      const accessLevel = (req as any).accessLevel || "restricted";
      if (accessLevel !== "full") {
        reply.status(403).send("Full access required to perform updates");
        return;
      }

      // 执行更新逻辑
      const result = await performUpdate();

      return result;
    } catch (error) {
      console.error("Failed to perform update:", error);
      reply.status(500).send({ error: "Failed to perform update" });
    }
  });

  // 获取日志文件列表端点
  server.app.get("/api/logs/files", async (req, reply) => {
    try {
      const logDir = join(homedir(), ".claude-code-router", "logs");
      const logFiles: Array<{ name: string; path: string; size: number; lastModified: string }> = [];

      if (existsSync(logDir)) {
        const files = readdirSync(logDir);

        for (const file of files) {
          if (file.endsWith('.log')) {
            const filePath = join(logDir, file);
            const stats = statSync(filePath);

            logFiles.push({
              name: file,
              path: filePath,
              size: stats.size,
              lastModified: stats.mtime.toISOString()
            });
          }
        }

        // 按修改时间倒序排列
        logFiles.sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime());
      }

      return logFiles;
    } catch (error) {
      console.error("Failed to get log files:", error);
      reply.status(500).send({ error: "Failed to get log files" });
    }
  });

  // 获取日志内容端点
  server.app.get("/api/logs", async (req, reply) => {
    try {
      const filePath = (req.query as any).file as string;
      let logFilePath: string;

      if (filePath) {
        // 如果指定了文件路径，使用指定的路径
        logFilePath = filePath;
      } else {
        // 如果没有指定文件路径，使用默认的日志文件路径
        logFilePath = join(homedir(), ".claude-code-router", "logs", "app.log");
      }

      if (!existsSync(logFilePath)) {
        return [];
      }

      const logContent = readFileSync(logFilePath, 'utf8');
      const logLines = logContent.split('\n').filter(line => line.trim())

      return logLines;
    } catch (error) {
      console.error("Failed to get logs:", error);
      reply.status(500).send({ error: "Failed to get logs" });
    }
  });

  // 清除日志内容端点
  server.app.delete("/api/logs", async (req, reply) => {
    try {
      const filePath = (req.query as any).file as string;
      let logFilePath: string;

      if (filePath) {
        // 如果指定了文件路径，使用指定的路径
        logFilePath = filePath;
      } else {
        // 如果没有指定文件路径，使用默认的日志文件路径
        logFilePath = join(homedir(), ".claude-code-router", "logs", "app.log");
      }

      if (existsSync(logFilePath)) {
        writeFileSync(logFilePath, '', 'utf8');
      }

      return { success: true, message: "Logs cleared successfully" };
    } catch (error) {
      console.error("Failed to clear logs:", error);
      reply.status(500).send({ error: "Failed to clear logs" });
    }
  });

  // Projects API
  server.app.get("/api/projects", async (req, reply) => {
    try {
      const projects = await projectManager.getProjects();
      return projects;
    } catch (error: any) {
      console.error("Failed to get projects:", error);
      reply.status(500).send({ error: "Failed to get projects" });
    }
  });

  server.app.post("/api/projects", async (req, reply) => {
    try {
      const { path } = req.body as { path: string };
      if (!path) {
        reply.status(400).send({ error: "Path is required" });
        return;
      }
      const project = await projectManager.addProject(path);
      return project;
    } catch (error: any) {
      console.error("Failed to add project:", error);
      reply.status(500).send({ error: error.message });
    }
  });

  server.app.delete("/api/projects/:id", async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      
      if (!id || id.trim() === '') {
        reply.status(400).send({ error: "Project ID is required" });
        return;
      }
      
      const project = await projectManager.getProject(id);
      if (!project) {
        reply.status(404).send({ error: `Project with ID ${id} not found` });
        return;
      }
      
      await projectManager.removeProject(id);
      reply.status(200).send({ success: true, message: `Project "${project.name}" deleted successfully` });
    } catch (error: any) {
      console.error("Failed to remove project:", error);
      reply.status(500).send({ error: error.message || "Failed to remove project" });
    }
  });

  server.app.post("/api/projects/:id/scan", async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const project = await projectManager.scanProject(id);
      return project;
    } catch (error: any) {
      console.error("Failed to scan project:", error);
      reply.status(500).send({ error: error.message });
    }
  });

  server.app.post("/api/projects/:id/agents/:agentId/model", async (req, reply) => {
    try {
      const { id, agentId } = req.params as { id: string; agentId: string };
      const { model } = req.body as { model: string };
      await projectManager.setAgentModel(id, agentId, model);
      return { success: true };
    } catch (error: any) {
      console.error("Failed to set agent model:", error);
      reply.status(500).send({ error: "Failed to set agent model" });
    }
  });

  // CLI detection endpoint
  server.app.get("/api/detect-cli", async (req, reply) => {
    try {
      const [geminiPath, codexPath] = await Promise.all([
        findExecutable("gemini"),
        findExecutable("codex"),
      ]);

      return {
        checkedAt: new Date().toISOString(),
        gemini: {
          installed: !!geminiPath,
          path: geminiPath,
        },
        codex: {
          installed: !!codexPath,
          path: codexPath,
        },
      };
    } catch (error) {
      console.error("Failed to detect CLI tools:", error);
      reply.status(500).send({
        error: "Failed to detect CLI tools",
        details: error instanceof Error ? error.message : String(error),
      });
    }
  });

  // Debug endpoint to show last routed model
  server.app.get("/api/debug/model", async (req, reply) => {
    const lastModel = getLastRoutedModel();
    const currentConfig = await readConfigFile();
    return { 
      lastRoutedModel: lastModel || "No requests routed yet",
      config: {
        default: currentConfig?.Router?.default || "Not configured"
      }
    };
  });

  return server;
};
