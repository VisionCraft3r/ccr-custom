import { useEffect } from 'react';
import { CheckCircle, XCircle, AlertCircle, X } from 'lucide-react';

interface ToastProps {
  message: string;
  type: 'success' | 'error' | 'warning';
  onClose: () => void;
}

export function Toast({ message, type, onClose }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 3000);

    return () => clearTimeout(timer);
  }, [onClose]);

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle className="h-5 w-5 text-accent" />;
      case 'error':
        return <XCircle className="h-5 w-5 text-destructive" />;
      case 'warning':
        return <AlertCircle className="h-5 w-5 text-accent" />;
      default:
        return null;
    }
  };

  const getBackgroundColor = () => {
    switch (type) {
      case 'success':
        return 'bg-accent/20 border-accent/40 text-accent-foreground';
      case 'error':
        return 'bg-destructive/20 border-destructive/40 text-destructive';
      case 'warning':
        return 'bg-accent/20 border-accent/40 text-accent-foreground';
      default:
        return 'bg-muted border-border text-foreground';
    }
  };

  return (
    <div className={`fixed top-4 right-4 z-50 flex items-center justify-between p-4 rounded-lg border shadow-lg ${getBackgroundColor()} transition-all duration-300 ease-in-out`}>
      <div className="flex items-center space-x-2">
        {getIcon()}
        <span className="text-sm font-medium">{message}</span>
      </div>
      <button 
        onClick={onClose}
        className="ml-4 text-muted-foreground hover:text-foreground focus:outline-none transition-colors"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}