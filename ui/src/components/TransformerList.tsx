import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Transformer } from "@/types";

interface TransformerListProps {
  transformers: Transformer[];
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

export function TransformerList({ transformers, onEdit, onRemove }: TransformerListProps) {
  // Handle case where transformers might be null or undefined
  if (!transformers || !Array.isArray(transformers)) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-center rounded-md border border-border bg-card p-8 text-muted-foreground animate-fade-in">
          No transformers configured
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {transformers.map((transformer, index) => {
        // Handle case where individual transformer might be null or undefined
        if (!transformer) {
          return (
            <div key={index} className="flex items-start justify-between rounded-md border border-border bg-card p-4 transition-all duration-300 hover:shadow-lg hover:scale-[1.02] animate-fade-in-up" style={{ animationDelay: `${index * 50}ms` }}>
              <div className="flex-1 space-y-1.5">
                <p className="text-md font-semibold text-card-foreground">Invalid Transformer</p>
                <p className="text-sm text-muted-foreground">Transformer data is missing</p>
              </div>
              <div className="ml-4 flex flex-shrink-0 items-center gap-2">
                <Button variant="ghost" size="icon" onClick={() => onEdit(index)} className="transition-all-ease hover:scale-110" disabled>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button variant="destructive" size="icon" onClick={() => onRemove(index)} className="transition-all duration-200 hover:scale-110">
                  <Trash2 className="h-4 w-4 text-current transition-colors duration-200" />
                </Button>
              </div>
            </div>
          );
        }

        // Handle case where transformer.path might be null or undefined
        const transformerPath = transformer.path || "Unnamed Transformer";
        
        // Handle case where transformer.parameters might be null or undefined
        const options = transformer.options || {};
        
        // Render parameters as tags in a single line
        const renderParameters = () => {
          if (!options || Object.keys(options).length === 0) {
            return <p className="text-sm text-muted-foreground">No parameters configured</p>;
          }
          
          return (
            <div className="flex flex-wrap gap-2 max-h-8 overflow-hidden">
              {Object.entries(options).map(([key, value]) => (
                <span 
                  key={key} 
                  className="inline-flex items-center px-2 py-1 rounded-md bg-secondary/30 text-xs font-medium text-foreground border border-primary/20 hover:bg-secondary/50 transition-all duration-200"
                >
                  <span className="text-muted-foreground">{key}:</span>
                  <span className="ml-1 text-foreground">{String(value)}</span>
                </span>
              ))}
            </div>
          );
        };

        return (
          <div key={index} className="flex items-start justify-between rounded-md border border-border bg-card/50 p-3 transition-all duration-300 hover:shadow-lg hover:scale-[1.01] animate-fade-in-up group" style={{ animationDelay: `${index * 50}ms` }}>
            <div className="flex-1 space-y-1">
              <p className="text-sm font-semibold text-card-foreground">{transformerPath}</p>
              {renderParameters()}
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
