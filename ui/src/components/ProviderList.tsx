import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Provider } from "@/types";

interface ProviderListProps {
  providers: Provider[];
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

export function ProviderList({ providers, onEdit, onRemove }: ProviderListProps) {
  // Handle case where providers might be null or undefined
  if (!providers || !Array.isArray(providers)) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-center rounded-md border border-border bg-card p-8 text-muted-foreground animate-fade-in">
          No providers configured
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {providers.map((provider, index) => {
        // Handle case where individual provider might be null or undefined
        if (!provider) {
          return (
            <div key={index} className="flex items-start justify-between rounded-md border border-border bg-card/50 p-3 transition-all duration-300 hover:shadow-lg hover:scale-[1.01] animate-fade-in-up" style={{ animationDelay: `${index * 50}ms` }}>
              <div className="flex-1 space-y-1">
                <p className="text-sm font-semibold text-card-foreground">Invalid Provider</p>
                <p className="text-xs text-muted-foreground">Provider data is missing</p>
              </div>
              <div className="ml-2 flex flex-shrink-0 items-center gap-1">
                <Button variant="ghost" size="icon" onClick={() => onEdit(index)} className="h-7 w-7 transition-all-ease hover:scale-110" disabled>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button variant="destructive" size="icon" onClick={() => onRemove(index)} className="h-7 w-7 transition-all duration-200 hover:scale-110">
                  <Trash2 className="h-3.5 w-3.5 text-current transition-colors duration-200" />
                </Button>
              </div>
            </div>
          );
        }

        // Handle case where provider.name might be null or undefined
        const providerName = provider.name || "Unnamed Provider";
        
        // Handle case where provider.api_base_url might be null or undefined
        const apiBaseUrl = provider.api_base_url || "No API URL";
        
        // Handle case where provider.models might be null or undefined
        const models = Array.isArray(provider.models) ? provider.models : [];

        return (
          <div key={index} className="flex items-start justify-between rounded-md border border-border bg-card/50 p-3 transition-all duration-300 hover:shadow-lg hover:scale-[1.01] animate-fade-in-up group" style={{ animationDelay: `${index * 50}ms` }}>
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-card-foreground">{providerName}</p>
                <p className="text-xs text-muted-foreground font-mono">{apiBaseUrl}</p>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {models.map((model, modelIndex) => (
                  // Handle case where model might be null or undefined
                  <Badge key={modelIndex} variant="outline" className="text-[10px] px-1.5 py-0 font-normal transition-all-ease hover:scale-105 bg-background/50" style={{ animationDelay: `${(index * 50) + (modelIndex * 30)}ms` }}>
                    {model || "Unnamed Model"}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="ml-2 flex flex-shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <Button variant="ghost" size="icon" onClick={() => onEdit(index)} className="h-7 w-7 transition-all-ease hover:scale-110">
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button variant="destructive" size="icon" onClick={() => onRemove(index)} className="h-7 w-7 transition-all duration-200 hover:scale-110">
                <Trash2 className="h-3.5 w-3.5 text-current transition-colors duration-200" />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}