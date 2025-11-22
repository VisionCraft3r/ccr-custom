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

    // Check if project already exists (by path)
    const existing = Object.values(this.data.projects).find(p => p.path === absolutePath);
    if (existing) {
      // Rescan just in case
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

    return this.scanProject(id);
  }

  async removeProject(id: string): Promise<void> {
    await this.ensureLoaded();
    if (this.data.projects[id]) {
      delete this.data.projects[id];
      await this.save();
    }
  }

  async scanProject(projectId: string): Promise<ProjectConfig> {
    await this.ensureLoaded();
    const project = this.data.projects[projectId];
    if (!project) {
      throw new Error(`Project ${projectId} not found`);
    }

    const agentsDir = path.join(project.path, ".bmad", "bmm", "agents");

    // Check if directory exists
    try {
      await fs.access(agentsDir);
    } catch {
      console.warn(`Agents directory not found at ${agentsDir}`);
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
    const foundAgentIds = new Set<string>();

    for (const filePath of mdFiles) {
      const relativePath = path.relative(project.path, filePath);
      let content = await fs.readFile(filePath, "utf-8");

      let agentId: string;
      const match = content.match(AGENT_ID_REGEX);

      if (match) {
        agentId = match[1];
      } else {
        // Inject ID
        agentId = uuidv4();
        const idTag = `\n\n<!-- CCR-AGENT-ID: ${agentId} -->`;
        // Check if file ends with newline
        if (!content.endsWith("\n")) {
          content += "\n";
        }
        await fs.writeFile(filePath, content + idTag);
      }

      foundAgentIds.add(agentId);

      // Update or create agent entry
      if (project.agents[agentId]) {
        project.agents[agentId].name = path.basename(filePath);
        project.agents[agentId].relativePath = relativePath;
        project.agents[agentId].absolutePath = filePath;
      } else {
        project.agents[agentId] = {
          id: agentId,
          name: path.basename(filePath),
          relativePath: relativePath,
          absolutePath: filePath,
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
      project.agents[agentId].model = model;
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
