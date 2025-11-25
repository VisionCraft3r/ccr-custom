import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { projectApi } from '@/lib/projectApi';
import type { ProjectConfig, AgentConfig } from '@/types';
import { useConfig } from '@/components/ConfigProvider';
import { Folder, RefreshCw, Trash2, FileCode, Save } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";

export function Projects() {
  const { t } = useTranslation();
  const [projects, setProjects] = useState<ProjectConfig[]>([]);
  const [newProjectPath, setNewProjectPath] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { config } = useConfig();
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Load projects on mount
  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      setIsLoading(true);
      const data = await projectApi.getProjects();
      setProjects(data);
    } catch (error) {
      console.error('Failed to load projects:', error);
      setToast({ message: 'Failed to load projects', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddProject = async () => {
    if (!newProjectPath) return;
    try {
      setIsLoading(true);
      // Sanitize path: trim whitespace and remove surrounding quotes (single or double)
      const sanitizedPath = newProjectPath.trim().replace(/^["']|["']$/g, '');
      await projectApi.addProject(sanitizedPath);
      setNewProjectPath('');
      await loadProjects();
      setToast({ message: 'Project added successfully', type: 'success' });
    } catch (error: any) {
      console.error('Failed to add project:', error);
      setToast({ message: `Failed to add project: ${error.message}`, type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteProject = async (id: string) => {
    const project = projects.find(p => p.id === id);
    const projectName = project?.name || 'this project';
    
    if (!confirm(`Are you sure you want to delete "${projectName}"? This action cannot be undone.`)) {
      return;
    }

    try {
      setIsLoading(true);
      await projectApi.deleteProject(id);
      await loadProjects();
      setToast({ message: `Project "${projectName}" deleted successfully`, type: 'success' });
    } catch (error: any) {
      console.error('Failed to delete project:', error);
      const errorMessage = error?.message || 'Unknown error occurred';
      setToast({ message: `Failed to delete project: ${errorMessage}`, type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleScanProject = async (id: string) => {
    try {
      setIsLoading(true);
      await projectApi.scanProject(id);
      await loadProjects();
      setToast({ message: 'Project scanned successfully', type: 'success' });
    } catch (error) {
      console.error('Failed to scan project:', error);
      setToast({ message: 'Failed to scan project', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAgentModelChange = async (projectId: string, agentId: string, model: string) => {
    try {
      await projectApi.setAgentModel(projectId, agentId, model);
      // Update local state optimistically or reload
      const updatedProjects = projects.map(p => {
        if (p.id === projectId) {
          return {
            ...p,
            agents: {
              ...p.agents,
              [agentId]: {
                ...p.agents[agentId],
                model
              }
            }
          };
        }
        return p;
      });
      setProjects(updatedProjects);
    } catch (error) {
      console.error('Failed to set agent model:', error);
      setToast({ message: 'Failed to set agent model', type: 'error' });
    }
  };

  // Get all available models from config
  const getAllModels = () => {
    if (!config?.Providers) return [];
    const models: { value: string; label: string }[] = [];
    config.Providers.forEach(provider => {
      provider.models.forEach(model => {
        models.push({
          value: `${provider.name},${model}`,
          label: `${provider.name} / ${model}`
        });
      });
    });
    return models;
  };

  const availableModels = getAllModels();

  return (
    <div className="space-y-6 p-4">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Projects (BMAD)</h2>
        <Button onClick={loadProjects} disabled={isLoading} variant="outline">
          <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Add Project */}
      <Card>
        <CardHeader>
          <CardTitle>Add Project</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <Input
              placeholder="Path to project root (containing .bmad/)"
              value={newProjectPath}
              onChange={(e) => setNewProjectPath(e.target.value)}
            />
            <Button onClick={handleAddProject} disabled={isLoading || !newProjectPath}>
              Add
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Project List */}
      <div className="space-y-4">
        {projects.map((project, index) => (
          <Card key={project.id} className="animate-fade-in-up" style={{ animationDelay: `${index * 100}ms` }}>
            <CardHeader className="flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <Folder className="h-5 w-5 text-blue-500" />
                <div>
                  <CardTitle>{project.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">{project.path}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => handleScanProject(project.id)} disabled={isLoading}>
                  <RefreshCw className="mr-2 h-4 w-4" /> Scan Agents
                </Button>
                <Button variant="destructive" size="sm" onClick={() => handleDeleteProject(project.id)} disabled={isLoading}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {Object.keys(project.agents).length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No agents found. Make sure .bmad/bmm/agents/ exists and contains .md files.</p>
              ) : (
                <div className="space-y-2">
                  {Object.values(project.agents).map((agent: AgentConfig) => (
                    <div key={agent.id} className="flex items-center justify-between p-2 bg-secondary/30 rounded border border-primary/10 transition-all duration-200 hover:bg-secondary/50 hover:scale-[1.02] animate-slide-in-right">
                      <div className="flex items-center gap-2">
                        <FileCode className="h-4 w-4 text-primary" />
                        <span className="font-medium">{agent.name}</span>
                        <span className="text-xs text-muted-foreground ml-2" title={agent.id}>ID: {agent.id.substring(0, 8)}...</span>
                      </div>
                      <div className="w-64">
                        <Select
                          value={agent.model || 'default'}
                          onValueChange={(val: string) => handleAgentModelChange(project.id, agent.id, val === 'default' ? '' : val)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Default Model" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="default">Default (Router Config)</SelectItem>
                            {availableModels.map(m => (
                              <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {agent.model && (agent.model.includes('cli-codex') || agent.model.includes('cli-gemini')) && (
                          <div className="mt-2 p-2 bg-accent/20 border border-accent/40 rounded text-xs text-accent-foreground">
                            <strong>{t("providers.cli_persona_warning_title")}:</strong> {t("providers.cli_persona_warning")}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

       {/* Simple Toast */}
       {toast && (
        <div className={`fixed bottom-4 right-4 p-4 rounded shadow-lg ${toast.type === 'error' ? 'bg-destructive/20 text-destructive border border-destructive/40' : 'bg-accent/20 text-accent-foreground border border-accent/40'}`}>
          {toast.message}
          <button className="ml-2 font-bold hover:opacity-70 transition-opacity" onClick={() => setToast(null)}>✕</button>
        </div>
      )}
    </div>
  );
}
