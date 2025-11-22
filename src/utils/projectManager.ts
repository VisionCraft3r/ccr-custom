import fs from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { HOME_DIR } from "../constants";

// Define interfaces
export interface AgentConfig {
  id: string;
  name: string;
  relativePath: string;
  absolutePath: string;
  model?: string;
}

export interface ProjectConfig {
  id: string;
  path: string;
  name: string;
  agents: Record<string, AgentConfig>; // Keyed by Agent ID
}

export interface ProjectsData {
  projects: Record<string, ProjectConfig>; // Keyed by Project ID
}

const PROJECTS_FILE = path.join(HOME_DIR, "projects.json");
const AGENT_ID_REGEX = /<!-- CCR-AGENT-ID: ([a-f0-9-]+) -->/;
const AGENT_MODEL_REGEX = /<!-- CCR-AGENT-MODEL: (.*?) -->/;

export class ProjectManager {
  private data: ProjectsData = { projects: {} };
  private loaded = false;

  constructor() {}

  private async ensureLoaded() {
    if (this.loaded) return;
    try {
      const content = await fs.readFile(PROJECTS_FILE, "utf-8");
      this.data = JSON.parse(content);
    } catch (error: any) {
      if (error.code !== "ENOENT") {
        console.error("Failed to load projects file:", error);
      }
      // If file doesn't exist, start with empty data
      this.data = { projects: {} };
    }
    this.loaded = true;
  }

  private async save() {
    await fs.writeFile(PROJECTS_FILE, JSON.stringify(this.data, null, 2));
  }

  async getProjects(): Promise<ProjectConfig[]> {
    await this.ensureLoaded();
    return Object.values(this.data.projects);
  }

  async getProject(id: string): Promise<ProjectConfig | undefined> {
    await this.ensureLoaded();
    return this.data.projects[id];
  }

  async addProject(projectPath: string): Promise<ProjectConfig> {
    await this.ensureLoaded();
    const absolutePath = path.resolve(projectPath);

    // Verify the path exists
    try {
      const stats = await fs.stat(absolutePath);
      if (!stats.isDirectory()) {
        throw new Error(`Path is not a directory: ${absolutePath}`);
      }
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        throw new Error(`Project directory does not exist: ${absolutePath}`);
      }
      throw error;
    }

    // Check if project already exists (by path)
    const existing = Object.values(this.data.projects).find(p => path.resolve(p.path) === absolutePath);
    if (existing) {
      // Rescan just in case
      console.log(`Project already exists, rescanning: ${existing.name}`);
      return this.scanProject(existing.id);
    }

    const projectName = path.basename(absolutePath);
    const id = uuidv4();

    const newProject: ProjectConfig = {
      id,
      path: absolutePath,
      name: projectName,
      agents: {}
    };

    this.data.projects[id] = newProject;
    await this.save();

    console.log(`Added project: ${projectName} at ${absolutePath}`);
    return this.scanProject(id);
  }

  async removeProject(id: string): Promise<void> {
    await this.ensureLoaded();
    const project = this.data.projects[id];
    if (!project) {
      return;
    }

    // Clean up agent files: remove CCR-AGENT-ID and CCR-AGENT-MODEL tags
    for (const agent of Object.values(project.agents)) {
      try {
        const filePath = agent.absolutePath;
        if (!filePath) {
          continue;
        }

        // Check if file exists
        try {
          await fs.access(filePath);
        } catch {
          // File doesn't exist, skip
          console.warn(`Agent file not found, skipping cleanup: ${filePath}`);
          continue;
        }

        // Read file content
        let content = await fs.readFile(filePath, "utf-8");
        let modified = false;

        // Remove CCR-AGENT-ID tag
        if (content.match(AGENT_ID_REGEX)) {
          content = content.replace(AGENT_ID_REGEX, '');
          modified = true;
        }

        // Remove CCR-AGENT-MODEL tag
        if (content.match(AGENT_MODEL_REGEX)) {
          content = content.replace(AGENT_MODEL_REGEX, '');
          modified = true;
        }

        // Write cleaned content back if modified
        if (modified) {
          // Clean up any trailing whitespace/newlines left by tag removal
          content = content.trimEnd();
          if (!content.endsWith("\n")) {
            content += "\n";
          }
          await fs.writeFile(filePath, content, "utf-8");
          console.log(`Cleaned up tags from agent file: ${filePath}`);
        }
      } catch (error: any) {
        console.error(`Failed to clean up agent file ${agent.absolutePath}:`, error.message);
        // Continue with other agents even if one fails
      }
    }

    // Remove project from data structure
    delete this.data.projects[id];
    await this.save();
    console.log(`Project ${id} removed and agent files cleaned up`);
  }

  async scanProject(projectId: string): Promise<ProjectConfig> {
    await this.ensureLoaded();
    const project = this.data.projects[projectId];
    if (!project) {
      throw new Error(`Project ${projectId} not found`);
    }

    // Ensure path is absolute and normalized
    const projectPath = path.resolve(project.path);
    const agentsDir = path.join(projectPath, ".bmad", "bmm", "agents");

    // Check if project directory exists
    try {
      await fs.access(projectPath);
    } catch (error: any) {
      const errorMsg = `Project directory not found at ${projectPath}: ${error.message}`;
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Check if agents directory exists
    try {
      await fs.access(agentsDir);
    } catch (error: any) {
      const errorMsg = `Agents directory not found at ${agentsDir}. Expected structure: <project-root>/.bmad/bmm/agents`;
      console.warn(errorMsg);
      // Return project with empty agents instead of throwing
      project.agents = {};
      await this.save();
      return project;
    }

    // Recursive scan for .md files
    // Using a simple recursive function since glob might not be installed
    const findMdFiles = async (dir: string): Promise<string[]> => {
      const files: string[] = [];
      const entries = await fs.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...(await findMdFiles(fullPath)));
        } else if (entry.isFile() && entry.name.endsWith(".md")) {
          files.push(fullPath);
        }
      }
      return files;
    };

    const mdFiles = await findMdFiles(agentsDir);
    
    if (mdFiles.length === 0) {
      console.warn(`No .md files found in ${agentsDir}`);
      project.agents = {};
      await this.save();
      return project;
    }

    console.log(`Found ${mdFiles.length} agent file(s) in ${agentsDir}`);
    const foundAgentIds = new Set<string>();

    for (const filePath of mdFiles) {
      const relativePath = path.relative(project.path, filePath);
      let content = await fs.readFile(filePath, "utf-8");

      let agentId: string;
      const match = content.match(AGENT_ID_REGEX);

      if (match) {
        agentId = match[1];
      } else {
        // Inject ID at the end of the file (persona content stays clean)
        agentId = uuidv4();
        // Trim trailing whitespace but keep at least one newline
        content = content.trimEnd();
        if (!content.endsWith("\n")) {
          content += "\n";
        }
        const idTag = `\n<!-- CCR-AGENT-ID: ${agentId} -->`;
        await fs.writeFile(filePath, content + idTag, "utf-8");
      }

      foundAgentIds.add(agentId);

      // Check if file contains a model tag
      let modelFromFile: string | undefined;
      const modelMatch = content.match(AGENT_MODEL_REGEX);
      if (modelMatch) {
        modelFromFile = modelMatch[1].trim();
        if (modelFromFile === '' || modelFromFile === 'default') {
          modelFromFile = undefined;
        }
      }

      // Update or create agent entry
      if (project.agents[agentId]) {
        project.agents[agentId].name = path.basename(filePath);
        project.agents[agentId].relativePath = relativePath;
        project.agents[agentId].absolutePath = filePath;
        // Sync model from file if present (file takes precedence)
        if (modelFromFile !== undefined) {
          project.agents[agentId].model = modelFromFile;
        }
      } else {
        project.agents[agentId] = {
          id: agentId,
          name: path.basename(filePath),
          relativePath: relativePath,
          absolutePath: filePath,
          model: modelFromFile,
        };
      }
    }

    // Remove agents that no longer exist in the scan (optional, maybe they were deleted)
    // For now, let's keep them or we could verify they exist.
    // But if we strictly sync with scan, we should remove missing ones.
    for (const id of Object.keys(project.agents)) {
        if (!foundAgentIds.has(id)) {
            // Check if file still exists or just tag was removed?
            // If tag removed, we would have generated a new one.
            // So this ID is effectively orphaned from this file.
            delete project.agents[id];
        }
    }

    await this.save();
    return project;
  }

  async setAgentModel(projectId: string, agentId: string, model: string): Promise<void> {
    await this.ensureLoaded();
    const project = this.data.projects[projectId];
    if (project && project.agents[agentId]) {
      const agent = project.agents[agentId];
      agent.model = model;
      
      // Update the agent file to include the model tag
      // Since agent files are persona activation files, we place metadata tags at the end
      try {
        const filePath = agent.absolutePath;
        let content = await fs.readFile(filePath, "utf-8");
        
        // Remove existing tags (both ID and model) - we'll re-add them at the end
        const idMatch = content.match(AGENT_ID_REGEX);
        content = content.replace(AGENT_ID_REGEX, '');
        content = content.replace(AGENT_MODEL_REGEX, '');
        
        // Trim trailing whitespace but keep at least one newline
        content = content.trimEnd();
        if (!content.endsWith("\n")) {
          content += "\n";
        }
        
        // Re-add ID tag (always present)
        if (idMatch) {
          content += `\n<!-- CCR-AGENT-ID: ${idMatch[1]} -->`;
        } else {
          // Shouldn't happen, but handle gracefully
          content += `\n<!-- CCR-AGENT-ID: ${agentId} -->`;
        }
        
        // Add model tag if model is set (after ID tag)
        if (model && model !== 'default' && model.trim() !== '') {
          content += `\n<!-- CCR-AGENT-MODEL: ${model} -->`;
          await fs.writeFile(filePath, content, "utf-8");
          console.log(`Updated agent file ${filePath} with model: ${model}`);
        } else {
          // Model is empty/default, just save without model tag
          await fs.writeFile(filePath, content, "utf-8");
          console.log(`Removed model tag from agent file ${filePath} (using default)`);
        }
      } catch (error: any) {
        console.error(`Failed to update agent file for ${agentId}:`, error.message);
        // Continue anyway - the model is still saved in projects.json
      }
      
      await this.save();
    }
  }

  async getModelByAgentId(agentId: string): Promise<string | undefined> {
    await this.ensureLoaded();
    // Search all projects for this agent ID
    // Since ID is unique (uuid), this is safe.
    for (const project of Object.values(this.data.projects)) {
      if (project.agents[agentId]) {
        return project.agents[agentId].model;
      }
    }
    return undefined;
  }
}

export const projectManager = new ProjectManager();
